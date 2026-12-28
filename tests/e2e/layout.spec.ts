import { expect, test, type Page } from '@playwright/test';
import {
  at,
  EVERY_DAY,
  type Insets,
  isPhone,
  LANDSCAPE,
  LONG_NAME,
  NOW,
  openWithEvents,
  openWithItems,
  rows,
  setInsets,
  showKeyboard,
  showView,
  textField,
  timeField,
} from '../helpers/e2e';

// 夜に試すと「入らない」が付くので、時刻をそろえる
test.beforeEach(({ page }) => page.clock.setFixedTime(NOW));

const scrollTop = (page: Page) =>
  page.evaluate(() =>
    Math.max(document.documentElement.scrollTop, document.querySelector('main')?.scrollTop ?? 0),
  );
const scrollTo = (page: Page, top: number) =>
  page.evaluate((y) => {
    document.documentElement.scrollTop = y;
    const main = document.querySelector('main');
    if (main) main.scrollTop = y;
  }, top);

interface Screen {
  width: number;
  height: number;
  insets?: Insets;
}
/** 確かめる幅。横向きで左右に切り欠きのある端末も、いつも確かめる */
const screens = (...widths: number[]): Screen[] => [
  ...widths.map((width) => ({ width, height: 740 })),
  ...LANDSCAPE,
];
const nameOf = ({ width, height, insets }: Screen) =>
  insets ? `切り欠きのある${width}×${height}px` : `${width}px`;

/** 切り欠きに入った部品、横スクロール、欠けた文字、44px未満の部品、4.5:1未満の文字、青いボタンの数を調べる */
const inspect = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) problems.push(`横スクロール ${root.scrollWidth}`);
    for (const el of document.querySelectorAll('.panel, .list, .today'))
      if (el.scrollWidth > el.clientWidth)
        problems.push(`中の横スクロール ${el.scrollWidth}/${el.clientWidth} ${el.className}`);

    const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = (color: string) => {
      const [r = 0, g = 0, b = 0] = channels(color).map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const surface = (start: Element) => {
      for (let el: Element | null = start; el; el = el.parentElement) {
        const color = getComputedStyle(el).backgroundColor;
        if ((channels(color)[3] ?? 1) > 0) return color;
      }
      return 'rgb(255, 255, 255)';
    };

    const probe = document.createElement('div');
    probe.style.cssText =
      'position: fixed; right: env(safe-area-inset-right); left: env(safe-area-inset-left)';
    root.append(probe);
    const safe = probe.getBoundingClientRect();
    probe.remove();

    for (const el of document.querySelectorAll<HTMLElement>('#root *')) {
      const box = el.getBoundingClientRect();
      const label = `${el.tagName}.${el.className} ${el.textContent?.slice(0, 12)}`;
      if (!box.width || el.closest('.visually-hidden, .highlight')) continue;
      if (el.matches('button, input') && (box.width < 43.9 || box.height < 43.9))
        problems.push(`小さい ${box.width}x${box.height} ${label}`);
      if (box.right > innerWidth + 0.5 || box.left < -0.5) problems.push(`はみ出し ${label}`);
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      // 背景と区切りの線は、端まで届いてよい
      if (
        (hasText || el.matches('button, input, img, svg, [role="dialog"]')) &&
        (box.right > safe.right + 0.5 || box.left < safe.left - 0.5)
      )
        problems.push(`切り欠き ${Math.round(box.left)}–${Math.round(box.right)} ${label}`);
      if (!hasText && !el.matches('input')) continue;
      // 文を書く欄は1行で、長い文は欄の中で横に動く
      if (
        !el.matches('.input') &&
        el.scrollWidth > el.clientWidth + 1 &&
        getComputedStyle(el).display !== 'inline'
      )
        problems.push(`欠け ${label}`);
      const [a, b] = [luminance(getComputedStyle(el).color), luminance(surface(el))];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) problems.push(`コントラスト ${ratio.toFixed(2)} ${label}`);
    }
    if (document.querySelectorAll('.primary').length > 1) problems.push('青いボタンが2つ以上');
    return problems;
  });

for (const screen of screens(360, 768, 899, 900, 1024, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: 主な状態のどれでも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // 色が変わる途中を測らない
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    const check = async (state: string) => {
      expect(await inspect(page), state).toEqual([]);
    };

    await page.goto('./');
    await check('何もない');
    await page.getByRole('button', { name: '追加' }).click();
    await check('名前が空');

    await openWithItems(page, 50);
    await check('50件');
    await textField(page).fill('映画の感想 1時間半');
    await check('書いている');
    await timeField(page).fill('0');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await check('時間の間違い');
    await page.keyboard.press('Escape');
    await rows(page).nth(2).getByRole('button').first().click();
    await check('直す');
    await page.getByRole('textbox', { name: '名前' }).fill('');
    await timeField(page).fill('あ');
    await page.keyboard.press('Enter');
    await check('直すときの間違い');
    await page.locator('.veil').click({ position: { x: 5, y: height - 10 } });
    await expect(page.locator('.toast')).toBeVisible();
    await check('知らせ');

    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await rows(page)
      .nth(1)
      .getByRole('button', { name: /を削除$/ })
      .click();
    await expect(page.locator('.problem')).toBeInViewport({ ratio: 1 });
    await check('保存できない');
    if (width >= 900) {
      expect((await page.locator('.problem').boundingBox())?.height).toBeLessThanOrEqual(47);
    }
  });
}

for (const screen of screens(360, 768, 899, 900, 1024, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: 予定と時間割のどの状態でも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    const check = async (state: string) => {
      expect(await inspect(page), state).toEqual([]);
    };

    await openWithEvents(
      page,
      [
        { name: '朝の打ち合わせ', start: at(10), minutes: 5, repeat: [0, 1, 2, 3, 4] },
        { name: LONG_NAME, start: at(12), minutes: 60, repeat: EVERY_DAY },
        { name: '来客', start: at(12, 30), minutes: 15 },
        { name: LONG_NAME, start: at(12, 30), minutes: 5 },
        { name: LONG_NAME, start: at(17), minutes: 5 },
        { name: '英会話', start: at(19), minutes: 60, repeat: [1, 5] },
      ],
      { plain: 20 },
    );
    await check('予定がある');
    await textField(page).fill('朝会 9:30-10:00 40分');
    await check('時刻を読み取った');
    await page.getByRole('switch', { name: 'くり返す' }).click();
    await check('毎日');
    await page.getByRole('button', { name: '曜日を選び直す' }).click();
    await check('曜日なし');
    await page.getByLabel('おわりの時刻').fill('09:00');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await check('時刻の間違い');
    await textField(page).fill('');
    // 低い画面では、開いた部品が一覧を隠している
    await page.keyboard.press('Escape');

    await page.locator('#name-event-2').click();
    await check('予定を直す');
    await page.getByLabel('おわりの時刻').fill('11:00');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await check('予定を直すときの間違い');
    await page.keyboard.press('Escape');

    await showView(page, '今日やること');
    await check('時間割');
    await page.locator('#skip-event-3').click();
    await expect(page.locator('.toast')).toBeVisible();
    await check('外した');
    await page.getByLabel('1日のおわり').fill('07:00');
    await expect(page.getByRole('alert')).toBeVisible();
    await check('使える時間の間違い');
    await showView(page, 'やりたいこと');
    await check('外した予定のある一覧');
  });
}

for (const screen of screens(360, 768, 899, 900, 1024, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: 選んだもののどの状態でも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    const check = async (state: string) => {
      await showView(page, 'やりたいこと');
      expect(await inspect(page), `${state}、一覧`).toEqual([]);
      if (width >= 900) return;
      await showView(page, '今日やること');
      expect(await inspect(page), `${state}、時間割`).toEqual([]);
      await showView(page, 'やりたいこと');
    };
    const pick = (name: string) =>
      page
        .getByRole('list', { name: 'やりたいこと' })
        .getByRole('switch', { name, exact: true })
        .click();

    await openWithEvents(
      page,
      [
        { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
        { name: '打ち合わせ', start: at(10), minutes: 60 },
      ],
      { plain: 20 },
    );
    await check('まだ選んでいない');
    for (const name of ['項目1', '項目2', LONG_NAME]) await pick(`今日やる: ${name}`);
    await check('1件入らない');
    await pick('今日やる: 項目4');
    await textField(page).fill('項目');
    await expect(page.getByRole('list', { name: 'もう書いてあるもの' })).toBeVisible();
    expect(await inspect(page), 'もう書いてあるもの').toEqual([]);
    await textField(page).fill('');
    await page.keyboard.press('Escape');

    await textField(page).fill('長い 13時間');
    await page.keyboard.press('Enter');
    await pick('今日やる: 長い');
    await check('2件入らない');
    await page.getByRole('button', { name: '入らない2件を今日から外す' }).click();
    await expect(page.locator('.toast')).toBeVisible();
    await check('外した');

    // 項目1（9:10–9:50）の途中に予定を重ねる
    await page.clock.setFixedTime(new Date(2026, 5, 10, 9, 20));
    await textField(page).fill('来客 9:30-10:00');
    await page.keyboard.press('Enter');
    await expect(page.locator('.verdict')).toContainText('時間が重なっています');
    await check('重なり');
    await page.clock.setFixedTime(new Date(2026, 5, 10, 10, 30));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('button', { name: 'いまから並べ直す' })).toBeVisible();
    await check('時間を過ぎた');
    await pick(`今日やる: ${LONG_NAME}`);
    await check('入らないものと、過ぎたもの');
    await showView(page, '今日やること');
    await page.getByLabel('1日のおわり').fill('11:20');
    await check('使える時間の外');
  });
}

for (const screen of screens(360, 768, 899, 900, 1024, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: 完了、手で決めた、横並び、確定のどの状態でも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    /** 項目の中の部品が、面からはみ出したり、重なったりしていないか */
    const crowded = () =>
      page.evaluate(() => {
        const problems: string[] = [];
        for (const block of document.querySelectorAll<HTMLElement>('.block')) {
          const face = block.getBoundingClientRect();
          const name = block.querySelector('.name')?.textContent?.slice(0, 6);
          const parts = [
            ...block.querySelectorAll('.name, .block-meta > span, .check, .skip'),
            ...(block.matches('.narrow') ? block.querySelectorAll('.handle') : []),
          ].map((part) => ({ part, box: part.getBoundingClientRect() }));
          for (const [i, { part, box }] of parts.entries()) {
            if (box.bottom > face.bottom + 0.5 || box.right > face.right + 0.5)
              problems.push(`面から出た ${name} ${part.className}`);
            for (const other of parts.slice(i + 1)) {
              const apart =
                box.right <= other.box.left + 0.5 ||
                other.box.right <= box.left + 0.5 ||
                box.bottom <= other.box.top + 0.5 ||
                other.box.bottom <= box.top + 0.5;
              if (!apart)
                problems.push(`重なった ${name} ${part.className} ${other.part.className}`);
            }
          }
        }
        return problems;
      });
    const check = async (state: string) => {
      await showView(page, 'やりたいこと');
      expect(await inspect(page), `${state}、一覧`).toEqual([]);
      await showView(page, '今日やること');
      expect(await inspect(page), `${state}、時間割`).toEqual([]);
      expect(await crowded(), `${state}、項目の中`).toEqual([]);
    };
    const move = async (name: string, time: string) => {
      await page.getByRole('button', { name: new RegExp(`^${name}、.*時刻を変える$`) }).click();
      await page.getByRole('dialog').locator('input').fill(time);
    };

    await openWithEvents(
      page,
      [
        { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
        { name: '打ち合わせ', start: at(10), minutes: 60 },
      ],
      { plain: 6 },
    );
    await textField(page).fill(`${LONG_NAME.slice(0, 36)}短い 5分`);
    await page.keyboard.press('Enter');
    for (const name of [`${LONG_NAME.slice(0, 36)}短い`, '項目1', '項目2', '項目4', '項目5'])
      await page
        .getByRole('list', { name: 'やりたいこと' })
        .getByRole('switch', { name: `今日やる: ${name}`, exact: true })
        .click();
    await showView(page, '今日やること');
    await check('選んだ');
    await page.getByRole('checkbox', { name: '項目1を完了にする' }).click();
    await check('完了');

    await move('項目2', '16:00');
    expect(await inspect(page), '時刻の欄').toEqual([]);
    await page.keyboard.press('Enter');
    await check('手で決めた');
    await move('項目2', '21:50');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('21:20までの時刻にしてください');
    expect(await inspect(page), '時刻の欄の間違い').toEqual([]);
    await page.keyboard.press('Escape');

    await move('項目2', '12:30');
    await page.keyboard.press('Enter');
    await check('2つ重なり');
    await move('項目4', '12:25');
    await page.keyboard.press('Enter');
    await check('3つ重なり');
    await move('項目5', '12:20');
    await page.keyboard.press('Enter');
    await check('4つ重なり');
    await page.getByRole('button', { name: '予定を確定' }).click();
    await check('確定');
    await page.getByRole('checkbox', { name: '項目4を完了にする' }).click();
    await check('完了と重なり');
    await page.clock.setFixedTime(new Date(2026, 5, 10, 14));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.verdict')).toContainText('時間を過ぎています');
    await check('確定して、過ぎた');
    await page.getByRole('button', { name: '空きに移す' }).click();
    await expect(page.locator('.verdict')).toContainText('今日中に収まります');
    await page.getByLabel('1日のおわり').fill('14:30');
    await check('確定して、使える時間の外');
    await page.getByLabel('1日のおわり').fill('22:00');
    while (await page.locator('.block .check[aria-checked="false"]').count())
      await page.locator('.block .check[aria-checked="false"]').first().click();
    await expect(page.locator('.verdict')).toContainText('全部終わりました');
    await check('全部終わった');
  });
}

for (const screen of screens(360, 768, 899, 900, 1024, 1199, 1200, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: くり返しのどの状態でも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    const check = async (state: string) => {
      expect(await inspect(page), state).toEqual([]);
    };
    const repeatSwitch = page.getByRole('switch', { name: 'くり返す' });
    await openWithItems(page, 10);
    await textField(page).fill('洗濯');
    await check('名前だけ');
    const panel = await page.locator('.add .panel').boundingBox();
    // 切り欠きの分だけ左の列が細いと、部品が2行になる。
    // 900pxでは、文字の幅が広い Actions（Linux）のフォントでも2行になる
    const isOneLine = !insets && (width > 900 || (width === 900 && process.platform === 'win32'));
    if (isOneLine) expect(panel?.height).toBeLessThanOrEqual(72);
    await repeatSwitch.click();
    await check('毎日');
    await page.getByRole('button', { name: '曜日を選び直す' }).click();
    await check('曜日なし');
    await page.getByRole('switch', { name: '時刻を決める' }).click();
    await check('予定で曜日なし');
    await page.getByRole('switch', { name: '時刻を決める' }).click();
    await page.keyboard.press('Enter');
    for (const words of ['毎日', '平日', '月火木金土日', '毎週土曜', '水 12:00']) {
      await textField(page).fill(`${LONG_NAME}${words.length} 20分 ${words}`);
      await check(`書いている ${words}`);
      await page.keyboard.press('Enter');
    }
    await check('一覧');
    await textField(page).fill(LONG_NAME);
    await expect(page.getByRole('list', { name: 'もう書いてあるもの' })).toBeVisible();
    await check('もう書いてあるもの');
    await textField(page).fill('');
    await page.keyboard.press('Escape');
    await rows(page).nth(1).locator('.row-name').click();
    await check('直す');
    await page.getByRole('switch', { name: 'くり返す' }).click();
    await check('くり返しを切った');
  });
}

for (const screen of screens(360, 768, 899, 900, 1024, 1440)) {
  const { width, height, insets } = screen;
  test(`${nameOf(screen)}: 新しい日の案内とリセットのどの状態でも、はみ出し、欠け、小さい部品、薄い文字がない`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    await setInsets(page, insets);
    const check = async (state: string) => {
      await showView(page, 'やりたいこと');
      expect(await inspect(page), `${state}、一覧`).toEqual([]);
      if (width >= 900) return;
      expect((await rows(page).first().boundingBox())?.y, state).toBeLessThanOrEqual(200);
      await showView(page, '今日やること');
      expect(await inspect(page), `${state}、時間割`).toEqual([]);
      await showView(page, 'やりたいこと');
    };
    const goTo = async (now: Date) => {
      await page.clock.setFixedTime(now);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    };
    const primary = () => page.locator('.primary').allTextContents();

    await openWithEvents(
      page,
      [
        { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
        { name: '歯医者', start: at(15), minutes: 60 },
      ],
      { plain: 12 },
    );
    for (const name of ['項目1', '項目2', '項目4'])
      await page.getByRole('switch', { name: `今日やる: ${name}`, exact: true }).click();
    await check('今日をリセット');
    await goTo(new Date(2026, 11, 30, 8));
    await expect(page.locator('.new-day')).toBeVisible();
    await check('新しい日、0件');
    expect(await primary()).toEqual(['リセット']);
    for (let i = 0; i < 10; i++) {
      await textField(page).fill(`${LONG_NAME.slice(0, 38)}${i} 5分 毎日`);
      if (i === 0) expect(await primary()).toEqual(['追加']);
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('.new-day')).toContainText('くり返す10件');
    await check('新しい日、10件');
    await goTo(new Date(2026, 11, 30, 10));
    await expect(page.locator('.verdict')).toContainText('時間を過ぎています');
    await check('新しい日と、過ぎたもの');
    expect(await primary()).toEqual(['いまから並べ直す']);
    await page.getByRole('button', { name: 'リセット', exact: true }).click();
    await expect(page.locator('.toast')).toBeVisible();
    await check('リセットした');
  });
}

test('一覧が、PC で12行以上、スマホで7行以上見える。一覧より上は200px以下', async ({ page }) => {
  await openWithItems(page, 50);
  const height = page.viewportSize()?.height ?? 0;
  const boxes = await Promise.all(
    (await rows(page).all()).slice(0, 20).map((r) => r.boundingBox()),
  );
  const visible = boxes.filter((box) => box && box.y + box.height <= height);
  expect(visible.length).toBeGreaterThanOrEqual(isPhone(page) ? 7 : 12);
  expect(boxes[0]?.y).toBeLessThanOrEqual(200);
});

test('名前だけを書いているとき、開く部品は PC で72px以下。一覧は動かない', async ({ page }) => {
  await openWithItems(page, 5);
  const before = await rows(page).first().boundingBox();
  await textField(page).fill('洗濯');
  const panel = await page.locator('.add .panel').boundingBox();
  if (!isPhone(page)) expect(panel?.height).toBeLessThanOrEqual(72);
  expect(await rows(page).first().boundingBox()).toEqual(before);
});

test('一覧の途中で、直す、削除、元に戻すをしても、位置が変わらない', async ({ page }) => {
  await openWithItems(page, 50);
  // 押す行が画面の端に近いと、Playwright が押す前に自分でスクロールする。
  // フォントで行の高さが変わっても、端から離れている所で確かめる
  await scrollTo(page, 640);
  const row = page.locator('[data-id="seed-20"]');
  const top = async () => Math.round((await row.boundingBox())?.y ?? NaN);
  const before = await top();

  await row.getByRole('button').first().click();
  await page.getByRole('button', { name: '長くする' }).click();
  await page.keyboard.press('Escape');
  expect(await scrollTop(page)).toBe(640);
  await page.getByRole('button', { name: '元に戻す' }).click();
  expect(await top()).toBe(before);

  await page.getByRole('button', { name: '項目21を削除' }).click();
  expect(await scrollTop(page)).toBe(640);
  await page.getByRole('button', { name: '元に戻す' }).click();
  expect(await top()).toBe(before);
});

test('一覧の途中を見ているときに別のタブで書いても、見ている行が動かない', async ({
  page,
  context,
}) => {
  await openWithItems(page, 50);
  await scrollTo(page, 600);
  const row = page.locator('[data-id="seed-20"]');
  const before = await row.boundingBox();
  const other = await context.newPage();
  await other.goto('./');
  await textField(other).fill('別のタブ');
  await other.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(51);
  expect((await row.boundingBox())?.y).toBeCloseTo(before?.y ?? NaN, 0);
});

test('追加すると、一覧の一番上を見せる', async ({ page }) => {
  await openWithItems(page, 50);
  await scrollTo(page, 600);
  await textField(page).fill('洗濯');
  await page.keyboard.press('Enter');
  expect(await scrollTop(page)).toBe(0);
  await expect(rows(page).first()).toBeInViewport({ ratio: 1 });
});

test('↑↓で移った行は、上の固定した部分に隠れない', async ({ page }) => {
  await openWithItems(page, 50);
  await textField(page).focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
  const focused = page.locator('[data-id="seed-10"]').getByRole('switch');
  await expect(focused).toBeFocused();
  const top = await page.locator('.top').boundingBox();
  expect((await focused.boundingBox())?.y).toBeGreaterThanOrEqual(
    (top?.y ?? 0) + (top?.height ?? 0),
  );
});

for (const how of ['画面の高さが420px', '見えている高さだけが420px'] as const) {
  test(`${how}でも、書く部品と編集のすべてに手が届く`, async ({ page }) => {
    const width = page.viewportSize()?.width ?? 360;
    await openWithItems(page, 50);
    const shrink = async () => {
      if (how === '画面の高さが420px') await page.setViewportSize({ width, height: 420 });
      else await showKeyboard(page, 420);
    };
    const reachable = async (container: string) => {
      const parts = page.locator(`${container} :is(button, input)`);
      expect(await parts.count()).toBeGreaterThan(2);
      for (const part of await parts.all()) {
        await part.scrollIntoViewIfNeeded();
        const box = await part.boundingBox();
        expect(box?.y).toBeGreaterThanOrEqual(0);
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(420);
      }
    };
    await textField(page).fill('項目 40分');
    await expect(page.getByRole('list', { name: 'もう書いてあるもの' })).toBeVisible();
    await shrink();
    await reachable('.add .panel');
    await page.getByRole('switch', { name: '時刻を決める' }).click();
    await page.getByRole('switch', { name: 'くり返す' }).click();
    await reachable('.add .panel');
    await textField(page).fill('');
    await page.keyboard.press('Escape');
    await rows(page).nth(4).getByRole('button').first().click();
    await reachable('.edit');
    await page.getByRole('switch', { name: '時刻を決める' }).click();
    await page.getByRole('switch', { name: 'くり返す' }).click();
    await reachable('.edit');
  });
}

test('キーボードが出ていても、知らせはその上に出る', async ({ page }) => {
  await openWithItems(page, 5);
  await showKeyboard(page, 420);
  await page.getByRole('button', { name: '項目1を削除' }).click();
  const toast = await page.locator('.toast').boundingBox();
  expect((toast?.y ?? 999) + (toast?.height ?? 0)).toBeLessThanOrEqual(420);
});

test('読み取った言葉の面が、欄の文字と同じ場所にある', async ({ page }) => {
  await page.goto('./');
  await textField(page).fill('洗濯 40分');
  const { mark, start } = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('.add input');
    const mark = document.querySelector('.highlight mark');
    if (!input || !mark) throw new Error('部品がない');
    const style = getComputedStyle(input);
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('canvas がない');
    context.font = `${style.fontSize} ${style.fontFamily}`;
    const textLeft =
      input.getBoundingClientRect().left +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.paddingLeft);
    return {
      mark: mark.getBoundingClientRect().left,
      start: textLeft + context.measureText('洗濯 ').width,
    };
  });
  expect(Math.abs(mark - start)).toBeLessThan(1);
});

test('直しているとき、名前が2行になっても、編集の場所は動かない', async ({ page }) => {
  await openWithItems(page, 10);
  await rows(page).nth(4).getByRole('button').first().click();
  const dialog = page.getByRole('dialog', { name: '直す' });
  const before = await dialog.boundingBox();
  const row = await rows(page).nth(4).boundingBox();
  await page.getByRole('textbox', { name: '名前' }).fill('とても長い名前'.repeat(15));
  expect((await rows(page).nth(4).boundingBox())?.height).toBeGreaterThan(row?.height ?? 999);
  expect(await dialog.boundingBox()).toEqual(before);
});

test('横向きのスマホでキーボードが出たときも、書く部品の一番下まで手が届く', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('./');
  await textField(page).fill('映画の感想 40分');
  await showKeyboard(page, 195);
  const restore = page.getByRole('button', { name: '「40分」を名前に戻す' });
  await restore.scrollIntoViewIfNeeded();
  const box = await restore.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(195);
});
