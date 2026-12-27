import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type BrowserContext, chromium, expect, type Page, test } from '@playwright/test';
import { blocks, isPhone, NOW, rows, showView, textField } from '../helpers/e2e';
import { BASE, buildVersion, filesIn, serve, type Site } from '../helpers/site';

let root: string;
let v1: string;
let v2: string;
let site: Site;

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'todo-plus-'));
  v1 = join(root, 'v1');
  v2 = join(root, 'v2');
  await buildVersion(v1, 'v1');
  await buildVersion(v2, 'v2');
});
test.afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
test.beforeEach(async ({ context }) => {
  site = await serve(v1);
  await context.clock.setFixedTime(NOW);
});
test.afterEach(async () => {
  await site.close();
});

/** Service Worker が動き始めるまで待つ。すべてのファイルを端末に置き終わっている */
const ready = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
const open = async (context: BrowserContext) => {
  const page = await context.newPage();
  await page.goto(site.url);
  return page;
};
/** `dir` の版のファイルがすべてそろい、その版の Service Worker に入れ替わるまで待つ */
const versionReady = (page: Page, dir: string) =>
  expect
    .poll(() =>
      page.evaluate(async (files) => {
        const registration = await navigator.serviceWorker.ready;
        if (registration.installing || registration.waiting) return false;
        for (const cacheName of await caches.keys()) {
          const found = await Promise.all(files.map((file) => caches.match(file, { cacheName })));
          if (found.every(Boolean)) return registration.active?.state === 'activated';
        }
        return false;
      }, filesOf(dir)),
    )
    .toBe(true);
const filesOf = (dir: string) => filesIn(dir).filter((file) => file !== 'sw.js');
/** 画面、スクリプト、見た目が、すべて同じ版 */
const expectVersion = async (page: Page, version: string) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Todo+ ${version}`);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--version')),
  ).toContain(version);
};
const goOffline = async (context: BrowserContext) => {
  site.isDown = true;
  await context.setOffline(true);
};
const goOnline = async (context: BrowserContext) => {
  site.isDown = false;
  await context.setOffline(false);
};
const pick = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'やりたいこと' })
    .getByRole('switch', { name: `今日やる: ${name}`, exact: true });
const write = async (page: Page, text: string) => {
  await textField(page).fill(text);
  await page.keyboard.press('Enter');
};
const undo = (page: Page) => page.getByRole('button', { name: '元に戻す' }).click();

test('R10: Chrome がホーム画面に追加できると判定し、名前は Todo+、枠なしで開く', async ({
  isMobile,
}) => {
  test.skip(isMobile, '画面の幅によらない');
  // いつもの画面は、シークレットウィンドウと同じ扱いになり、追加できない
  const context = await chromium.launchPersistentContext('', { channel: 'chrome' });
  try {
    const page = await open(context);
    await ready(page);
    await page.reload();
    const chrome = await context.newCDPSession(page);
    const { errors, data, url } = await chrome.send('Page.getAppManifest');
    expect(errors).toEqual([]);
    expect((await chrome.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);

    const manifest = JSON.parse(data ?? '') as {
      id: string;
      start_url: string;
      scope: string;
      icons: { src: string; sizes: string; type: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({
      name: 'Todo+',
      short_name: 'Todo+',
      display: 'standalone',
      theme_color: '#FFFFFF',
      background_color: '#FFFFFF',
    });
    // 同じ持ち主のほかのサイトと、同じアプリだと思われない
    expect(new URL(manifest.id, new URL(site.url).origin).href).toBe(site.url);
    expect(new URL(manifest.start_url, url).href).toBe(site.url);
    expect(new URL(manifest.scope, url).href).toBe(site.url);

    expect(manifest.icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`).sort()).toEqual([
      '192x192 any',
      '192x192 maskable',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png');
      expect(await sizeOf(page, new URL(icon.src, url).href)).toBe(icon.sizes);
    }
  } finally {
    await context.close();
  }
});

const sizeOf = (page: Page, src: string) =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return `${image.naturalWidth}x${image.naturalHeight}`;
  }, src);

test('R10: iPhone のホーム画面でも、名前は Todo+ で、180px のアイコンになる', async ({ page }) => {
  await page.goto(site.url);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    'content',
    'Todo+',
  );
  const icon = await page
    .locator('link[rel="apple-touch-icon"]')
    .evaluate((link) => (link as HTMLLinkElement).href);
  expect(await sizeOf(page, icon)).toBe('180x180');
});

test('R10: 一度開いた後は、通信がなくても、書く、選ぶ、完了、リセット、元に戻す、開き直しができる', async ({
  context,
}) => {
  const first = await open(context);
  await ready(first);
  await first.close();
  await goOffline(context);

  const page = await open(context);
  await write(page, '洗濯 40分');
  await write(page, '買い物 30分');
  await pick(page, '洗濯').click();
  await showView(page, '今日やること');
  await page.getByRole('checkbox', { name: '洗濯を完了にする' }).click();
  await page.getByRole('button', { name: '今日をリセット' }).click();
  await expect(blocks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveText(['買い物30分']);
  await undo(page);
  await showView(page, '今日やること');
  await expect(page.getByRole('checkbox', { name: '洗濯を完了にする' })).toBeChecked();
  await page.close();

  const again = await open(context);
  await expect(rows(again)).toHaveCount(2);
  await showView(again, '今日やること');
  await expect(again.getByRole('checkbox', { name: '洗濯を完了にする' })).toBeChecked();
  await again.reload();
  await expect(rows(again)).toHaveCount(2);
});

test('R10: 通信がなくても、まだ一度も開いていないファイルまで、すべて読める', async ({
  context,
}) => {
  const page = await open(context);
  await ready(page);
  await goOffline(context);
  await page.reload();
  const broken = await page.evaluate(async (files) => {
    const results = await Promise.all(
      files.map(async (file) => {
        const response = await fetch(file, { cache: 'reload' }).catch(() => null);
        return response?.ok ? null : file;
      }),
    );
    return results.filter((file) => file !== null);
  }, filesOf(v1));
  expect(broken).toEqual([]);
});

test('R10: 新しい版が出ても、使っている途中のタブは変わらず、次に開くと新しい版になる', async ({
  context,
}) => {
  const old = await open(context);
  await write(old, '洗濯 40分');
  await textField(old).fill('書きかけの文');
  await ready(old);

  site.dir = v2;
  // 新しい版に気づく1回目。待たせず、前の版で開く
  const noticed = await open(context);
  await expectVersion(noticed, 'v1');
  await versionReady(noticed, v2);
  await expectVersion(noticed, 'v1');

  const next = await open(context);
  await expectVersion(next, 'v2');
  await expect(rows(next)).toHaveCount(1);

  // 前の版のタブは、読み込み直されず、書きかけのまま使い続けられる
  await expectVersion(old, 'v1');
  await expect(textField(old)).toHaveValue('書きかけの文');
  await expect(old.getByRole('dialog')).toHaveCount(0);
  await expect(old.locator('.toast')).toHaveCount(0);
  await write(old, '買い物 30分');
  await expect(rows(next)).toHaveCount(2);
  // 公開先から消えた前の版のファイルも、まだ読める。ブラウザの10分のキャッシュには頼らない
  const statuses = await old.evaluate(
    (files) =>
      Promise.all(files.map(async (file) => (await fetch(file, { cache: 'reload' })).status)),
    filesOf(v1),
  );
  expect(new Set(statuses)).toEqual(new Set([200]));

  await noticed.reload();
  await expectVersion(noticed, 'v2');
  expect(site.log.filter(({ status }) => status !== 200)).toEqual([]);
});

test('R10: 新しい版が出ていても、通信が切れていれば前の版で開き、つながると新しい版になる', async ({
  context,
}) => {
  const first = await open(context);
  await ready(first);
  await first.close();
  site.dir = v2;
  await goOffline(context);

  const offline = await open(context);
  await expectVersion(offline, 'v1');
  await write(offline, '洗濯 40分');
  await offline.close();

  await goOnline(context);
  const noticed = await open(context);
  await versionReady(noticed, v2);
  await noticed.close();
  await goOffline(context);
  const next = await open(context);
  await expectVersion(next, 'v2');
  await expect(rows(next)).toHaveCount(1);
});

test('R10: 開いたまま戻ってきたときも、新しい版に気づき、次に開くと新しい版になる', async ({
  context,
}) => {
  const page = await open(context);
  await ready(page);
  site.dir = v2;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await versionReady(page, v2);
  await expectVersion(page, 'v1');
  await page.close();
  await expectVersion(await open(context), 'v2');
});

test('R10: 公開の途中で前と新しい版のファイルが混ざって届いても、混ぜずに前の版を使う', async ({
  context,
}) => {
  const first = await open(context);
  await ready(first);
  await first.close();
  site.dir = v2;
  site.overrides.set('index.html', readFileSync(join(v1, 'index.html')));

  const page = await open(context);
  await expect.poll(() => site.log.filter(({ path }) => path === `${BASE}sw.js`).length).toBe(2);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        return registration.installing === null && registration.waiting === null;
      }),
    )
    .toBe(true);
  await page.close();
  await goOffline(context);
  const offline = await open(context);
  await expectVersion(offline, 'v1');
  await offline.close();

  await goOnline(context);
  site.overrides.clear();
  const noticed = await open(context);
  await versionReady(noticed, v2);
  await noticed.close();
  await expectVersion(await open(context), 'v2');
});

test('R10: 同じ持ち主のほかのサイトのキャッシュには触らず、自分の前の版だけを片付ける', async ({
  context,
}) => {
  const first = await open(context);
  await first.evaluate(async () => {
    const other = await caches.open('other-site-v1');
    await other.put('/other/', new Response('ほかのサイト'));
  });
  await ready(first);
  site.dir = v2;
  await first.reload();
  await versionReady(first, v2);
  await first.close();

  const page = await open(context);
  await expectVersion(page, 'v2');
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(2);
  expect(await page.evaluate(async () => (await caches.match('/other/'))?.text())).toBe(
    'ほかのサイト',
  );
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(
    site.url,
  );
  await goOffline(context);
  await page.reload();
  await expectVersion(page, 'v2');
});

test('R10: 端末に置いたファイルを消されても、次に開いたときに置き直す', async ({ context }) => {
  const first = await open(context);
  await ready(first);
  await first.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
  });
  await first.close();

  const page = await open(context);
  await expectVersion(page, 'v1');
  await versionReady(page, v1);
  await goOffline(context);
  await page.reload();
  await expectVersion(page, 'v1');
});

for (const [name, block] of [
  [
    'Service Worker がない',
    () => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker') as unknown,
  ],
  [
    '登録を断られる',
    () => {
      // 開く前の空のページには、もともとない
      if (!('serviceWorker' in navigator)) return;
      ServiceWorkerContainer.prototype.register = () =>
        Promise.reject(new DOMException('使えません', 'SecurityError'));
    },
  ],
  ['sw.js が届かない', null],
] as const) {
  test(`R10: ${name}ときも、アプリは動き、内容が残る`, async ({ context }) => {
    if (block) await context.addInitScript(block);
    else site.overrides.set('sw.js', null);
    const problems: unknown[] = [];
    context.on('weberror', (error) => problems.push(error.error()));
    const page = await open(context);
    await write(page, '洗濯 40分');
    await pick(page, '洗濯').click();
    await page.reload();
    await expect(pick(page, '洗濯')).toBeChecked();
    await expectVersion(page, 'v1');
    expect(problems).toEqual([]);
  });
}

test('R9・R11: 全部の画面を操作しても、自分のファイルを読むだけで、404も、外への通信もない', async ({
  context,
}) => {
  const requests: { url: string; method: string; body: string | null }[] = [];
  context.on('request', (request) =>
    requests.push({ url: request.url(), method: request.method(), body: request.postData() }),
  );
  const sockets: string[] = [];
  context.on('page', (page) => page.on('websocket', (socket) => sockets.push(socket.url())));

  const page = await open(context);
  await ready(page);
  await write(page, '洗濯 40分 毎日');
  await write(page, '買い物');
  await write(page, '昼食 12:00-13:00 毎日');
  await write(page, '読書 1時間');
  await pick(page, '買い物').click();
  await rows(page).filter({ hasText: '読書' }).getByRole('button').first().click();
  const edit = page.getByRole('dialog', { name: '直す' });
  await edit.getByRole('textbox').first().fill('読書の続き');
  await edit.getByRole('switch', { name: 'くり返す' }).click();
  await edit.getByRole('switch', { name: '時刻を決める' }).click();
  await page.keyboard.press('Escape');
  await expect(edit).toHaveCount(0);
  await page.getByRole('button', { name: '買い物を削除' }).click();
  await undo(page);
  await showView(page, '今日やること');
  await page.getByRole('button', { name: '洗濯、', exact: false }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: '洗濯を完了にする' }).click();
  await page.getByRole('button', { name: '予定を確定' }).click();
  await page.getByRole('button', { name: '確定を解除' }).click();
  await page.getByRole('button', { name: '昼食を今日から外す' }).click();
  await page.getByLabel('1日のおわり').fill('21:00');
  await page.getByRole('button', { name: '今日をリセット' }).click();
  await undo(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Todo+ v1');

  const own = new Set(['', ...filesIn(v1)].map((file) => site.url + file));
  expect(requests.length).toBeGreaterThan(5);
  expect(
    requests.filter(({ url, method, body }) =>
      !own.has(url) && !url.startsWith('data:') ? true : method !== 'GET' || body !== null,
    ),
  ).toEqual([]);
  expect(sockets).toEqual([]);
  expect(site.log.filter(({ status }) => status !== 200)).toEqual([]);
});

test('R10: 時計の帯とホームバーがある端末でも、部品が重ならない', async ({ page }) => {
  const TOP = 59;
  const BOTTOM = 34;
  const chrome = await page.context().newCDPSession(page);
  await chrome.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { top: TOP, topMax: TOP, bottom: BOTTOM, bottomMax: BOTTOM },
  });
  await page.goto(site.url);
  const height = page.viewportSize()?.height ?? NaN;
  /** 見えている部品のうち、帯かホームバーに重なるもの */
  const covered = () =>
    page.evaluate(
      ({ top, bottom }) => {
        const dialog = document.querySelector('[role="dialog"]');
        const scope = dialog ?? document.querySelector('.app');
        // 中でスクロールする一覧は、最後までスクロールすれば見えるので、別に見る
        return [...(scope?.querySelectorAll('button, input, h1, p, .logo') ?? []), dialog]
          .filter((el) => el !== null && !el.closest('main, .today'))
          .filter((el) => {
            const box = el?.getBoundingClientRect();
            return box && box.height > 0 && (box.top < top || box.bottom > bottom);
          })
          .map((el) => `${el?.tagName} ${el?.textContent}`);
      },
      { top: TOP, bottom: height - BOTTOM },
    );
  expect(await covered()).toEqual([]);
  await textField(page).focus();
  await textField(page).fill('昼食 12:00-13:00 毎日');
  expect(await covered()).toEqual([]);
  await page.keyboard.press('Enter');
  for (let i = 0; i < 20; i++) await write(page, `項目${i}`);
  await textField(page).blur();
  expect(await covered()).toEqual([]);

  // スクロールしても、上の帯に行がはみ出さない
  await page.mouse.move(100, height / 2);
  await page.mouse.wheel(0, 3000);
  if (isPhone(page)) {
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollTop))
      .toBeGreaterThan(100);
    expect((await page.locator('.top').boundingBox())?.y).toBe(0);
  }
  const lastRow = async () => {
    const box = await rows(page).last().boundingBox();
    return (box?.y ?? NaN) + (box?.height ?? NaN);
  };
  await expect.poll(lastRow).toBeLessThanOrEqual(height - BOTTOM);
  expect(await covered()).toEqual([]);

  // 一番下の行の近くに開く編集
  await rows(page).last().getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await covered()).toEqual([]);
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 0, height: 420 });
  await expect
    .poll(async () => {
      const box = await page.getByRole('dialog').boundingBox();
      return box && box.y >= TOP && box.y + box.height <= 420 - BOTTOM;
    })
    .toBe(true);
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 0, height });
  await page.keyboard.press('Escape');
  await rows(page).last().getByRole('button', { name: /削除$/ }).click();
  await expect(page.locator('.toast')).toBeVisible();
  expect(await covered()).toEqual([]);
});
