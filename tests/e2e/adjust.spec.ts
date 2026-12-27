import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  at,
  blocks,
  EVERY_DAY,
  isPhone,
  LANDSCAPE,
  openWithEvents,
  openWithItems,
  NOW,
  rows,
  setInsets,
  type SeedEvent,
  showView,
  textField,
} from '../helpers/e2e';

const DAY: SeedEvent[] = [
  { name: '打ち合わせ', start: at(10), minutes: 60, repeat: EVERY_DAY },
  { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
];
const REASON = '確定済みなので、動かしていません。時刻を押すと変えられます';

const verdict = (page: Page) => page.getByRole('region', { name: '今日中に終わるか' });
const toast = (page: Page) => page.locator('.toast');
const pick = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'やりたいこと' })
    .getByRole('switch', { name: `今日やる: ${name}`, exact: true });
const block = (page: Page, name: string) =>
  blocks(page).filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
const handle = (page: Page, name: string) => block(page, name).locator('.handle');
const check = (page: Page, name: string) =>
  blocks(page).getByRole('checkbox', { name: `${name}を完了にする` });
const timeInput = (page: Page) =>
  page.getByRole('dialog', { name: 'はじめる時刻' }).locator('input');
const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('見えていない');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
};
const scrollTop = (page: Page) =>
  page.evaluate(() =>
    Math.max(document.documentElement.scrollTop, document.querySelector('.today')?.scrollTop ?? 0),
  );

/** 書いて選び、「今日やること」を開く */
const openChosen = async (page: Page, texts: string[], now?: Date, events = DAY) => {
  await openWithEvents(page, events, { now });
  for (const text of texts) {
    await textField(page).fill(text);
    await page.keyboard.press('Enter');
    await pick(page, text.split(' ')[0] ?? '').click();
  }
  await showView(page, '今日やること');
  await settled(page);
};
/** 位置が変わる動き（0.2秒）が終わるのを待つ */
const settled = (page: Page) => page.waitForTimeout(350);

/** 指か、マウスで引く。`move` は、押した所からの高さ */
async function grab(page: Page, target: Locator, byTouch = isPhone(page)) {
  const box = await boxOf(target);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (!byTouch) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    return {
      move: (dy: number) => page.mouse.move(x, y + dy, { steps: 5 }),
      release: () => page.mouse.up(),
    };
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }],
    });
  await touch('touchStart');
  let last = 0;
  return {
    move: async (dy: number) => {
      const from = last;
      for (let i = 1; i <= 5; i++) await touch('touchMove', from + ((dy - from) * i) / 5);
      last = dy;
    },
    release: () => touch('touchEnd'),
  };
}

test('R5: 左の時刻を、PC はマウス、スマホは指で引いて動かせる。開き直しても残る', async ({
  page,
}) => {
  await openChosen(page, ['洗濯 60分']);
  await expect(handle(page, '洗濯')).toContainText('11:00');
  // 2時間分、下へ
  const hold = await grab(page, handle(page, '洗濯'));
  const before = await scrollTop(page);
  await hold.move(132);
  await expect(handle(page, '洗濯')).toContainText('13:00');
  await expect(block(page, '洗濯')).toHaveCSS('box-shadow', /rgba/);
  await hold.release();
  await expect(toast(page)).toContainText('「洗濯」を13:00に動かしました');
  await expect(block(page, '洗濯')).toContainText('手で動かした');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 指でなぞっても、画面はスクロールしない
  expect(await scrollTop(page)).toBe(before);

  await page.reload();
  await showView(page, '今日やること');
  await expect(handle(page, '洗濯')).toContainText('13:00');
  await expect(block(page, '洗濯')).toContainText('手で動かした');

  // 押すだけなら、欄が開く
  await handle(page, '洗濯').click();
  await expect(timeInput(page)).toBeFocused();
  await page.getByRole('button', { name: '自動に戻す' }).click();
  await expect(handle(page, '洗濯')).toContainText('11:00');
});

test('R5: 項目の本体は、マウスなら引ける。指ならスクロールし、項目は動かない', async ({ page }) => {
  await openChosen(page, ['洗濯 60分', '読書 60分']);
  const hold = await grab(page, block(page, '読書').locator('.block-name'));
  if (isPhone(page)) {
    await hold.move(-200);
    await hold.release();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
    await expect(handle(page, '読書')).toContainText('13:00');
  } else {
    await hold.move(132);
    await hold.release();
    await expect(handle(page, '読書')).toContainText('15:00');
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('R5: 端の近くの項目を反対へ引いても、端へはスクロールしない', async ({ page }) => {
  await openChosen(page, ['洗濯 60分']);
  const target = handle(page, '洗濯');
  const bottom = isPhone(page) ? (await boxOf(page.locator('.bar'))).y : 900;
  // 項目の時刻が、下の端のすぐ上に来るようにする
  await page.getByLabel('1日のはじまり').fill('00:00');
  await settled(page);
  const { y } = await boxOf(target);
  await page.evaluate(
    (dy) => {
      const today = document.querySelector('.today');
      if (today) today.scrollTop += dy;
      document.documentElement.scrollTop += dy;
    },
    y - (bottom - 50),
  );
  const before = await scrollTop(page);
  const hold = await grab(page, target);
  await hold.move(-10);
  await settled(page);
  expect(await scrollTop(page)).toBe(before);
  await hold.release();
});

test('R5: 画面の端まで引くと、自動でスクロールする。Esc で引く前に戻る', async ({ page }) => {
  await openChosen(page, ['洗濯 60分']);
  const [grabbed, bottom] = [
    await boxOf(handle(page, '洗濯')),
    isPhone(page) ? (await boxOf(page.locator('.bar'))).y : 900,
  ];
  const hold = await grab(page, handle(page, '洗濯'));
  await hold.move(bottom - 20 - (grabbed.y + grabbed.height / 2));
  await expect(handle(page, '洗濯')).toContainText('21:00', { timeout: 10_000 });
  // 引いている項目は、指の下に残っている
  await page.keyboard.press('Escape');
  await expect(handle(page, '洗濯')).toContainText('11:00');
  await hold.release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(toast(page)).toHaveCount(0);
});

for (const [when, now, wait, after] of [
  ['1分たっても', NOW, 60_000, '6月10日（水）'],
  ['日付をまたいでも', new Date(2026, 5, 10, 23, 58), 5 * 60_000, '6月11日（木）'],
] as const) {
  test(`R5: 引いている途中に${when}、項目は指の下に残る`, async ({ page }) => {
    await openWithEvents(page, [], { now });
    await textField(page).fill('洗濯 60分');
    await page.keyboard.press('Enter');
    await showView(page, '今日やること');
    // 夜でも置けるように、使える時間を終わりまで広げておく
    await page.getByLabel('1日のおわり').fill('23:59');
    await showView(page, 'やりたいこと');
    if (now === NOW) await pick(page, '洗濯').click();
    else {
      // 23:58には入らないので、始まりを持つものを保存しておく
      await page.evaluate(() => {
        const doc = JSON.parse(localStorage.getItem('todo-plus') ?? '') as {
          items: { today?: unknown }[];
        };
        const day = Date.UTC(2026, 5, 10) / 86_400_000;
        for (const item of doc.items)
          item.today = {
            at: Date.now(),
            chosen: { day, order: 1 },
            placedAt: 1,
            manual: { day, start: 22 * 60 + 55 },
          };
        localStorage.setItem('todo-plus', JSON.stringify(doc));
      });
      await page.reload();
    }
    await showView(page, '今日やること');
    await settled(page);
    const target = handle(page, '洗濯');
    const hold = await grab(page, target);
    await hold.move(-70);
    await settled(page);
    const [box, time] = [await boxOf(block(page, '洗濯')), await target.textContent()];
    await page.clock.runFor(wait);
    expect(await boxOf(block(page, '洗濯'))).toEqual(box);
    expect(await target.textContent()).toBe(time);
    await expect(page.locator('.date')).toHaveText('6月10日（水）');
    // 新しい日の案内も、離すまで出さない
    await expect(page.locator('.new-day')).toHaveCount(0);
    await hold.release();
    await expect(page.locator('.date')).toHaveText(after);
    await expect(page.locator('.new-day')).toHaveCount(now === NOW ? 0 : 1);
    await expect(target).toHaveText(time ?? '');
    await expect(toast(page)).toContainText('に動かしました');
  });
}

test('R5: Shift+↑ を6回押すと13:00が11:30に。横に並んでも、端まで、フォーカスが消えない', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openChosen(page, ['読書 50分', '洗濯 60分', '片づけ 45分']);
  const target = handle(page, '片づけ');
  await expect(target).toContainText('13:00');
  await target.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect(target).toContainText('11:30');
  await expect(block(page, '片づけ')).toHaveClass(/narrow/);
  await expect(target).toBeFocused();
  // 続けて動かしている間も、見える所にある
  const visible = async () => {
    await settled(page);
    const [box, top] = [await boxOf(target), await boxOf(page.locator('.lock-bar'))];
    expect(box.y).toBeGreaterThanOrEqual(top.bottom - 1);
    expect(box.bottom).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) + 1);
  };
  await visible();
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+ArrowUp');
  await expect(target).toContainText('8:00');
  await expect(target).toBeFocused();
  await visible();
  for (let i = 0; i < 60; i++) await page.keyboard.press('Shift+ArrowDown');
  await expect(target).toContainText('21:15');
  await expect(target).toBeFocused();
  await visible();
  await toast(page).getByRole('button', { name: '元に戻す' }).click();
  await expect(target).toContainText('13:00');
  await expect(block(page, '片づけ')).not.toContainText('手で動かした');
});

test('R5: 後から動かしたものほど右。1手で空きに移し、1手で戻す', async ({ page }) => {
  await openChosen(page, ['片づけ 45分', '洗濯 40分'], NOW, DAY.slice(1));
  const move = async (name: string, time: string) => {
    await handle(page, name).click();
    await timeInput(page).fill(time);
    await page.keyboard.press('Enter');
  };
  const order = async () => {
    await settled(page);
    const boxes = await Promise.all(
      ['昼食', '片づけ', '洗濯'].map(async (name) => ({
        name,
        ...(await boxOf(block(page, name))),
      })),
    );
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(a.right <= b.x + 0.5 || b.right <= a.x + 0.5, `${a.name}と${b.name}`).toBe(true);
    return boxes.sort((a, b) => a.x - b.x).map(({ name }) => name);
  };
  await move('片づけ', '11:30');
  await move('洗濯', '11:25');
  expect(await order()).toEqual(['昼食', '片づけ', '洗濯']);
  await move('片づけ', '11:35');
  expect(await order()).toEqual(['昼食', '洗濯', '片づけ']);
  await expect(verdict(page)).toContainText('時間が重なっています');
  await expect(block(page, '洗濯')).toContainText('重なり');

  await page.getByRole('button', { name: '空きに移す' }).click();
  await expect(verdict(page)).toContainText('今日中に収まります');
  await expect(toast(page).getByRole('button', { name: '元に戻す' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(verdict(page)).toContainText('時間が重なっています');
  expect(await order()).toEqual(['昼食', '洗濯', '片づけ']);
});

test('R7・R6: 11:00からの洗濯を早く完了にしても、「空き」の文字がどの項目の面とも重ならない', async ({
  page,
}) => {
  await openChosen(page, ['読書 50分', '洗濯 40分']);
  await expect(handle(page, '洗濯')).toContainText('11:00');
  await check(page, '洗濯').click();
  await expect(check(page, '洗濯')).toBeChecked();
  await settled(page);
  await expect(page.locator('.gap span').first()).toHaveText('空き 11:00から1時間');
  const gaps = await Promise.all((await page.locator('.gap span').all()).map(boxOf));
  const faces = await Promise.all((await blocks(page).all()).map(boxOf));
  expect(gaps.length).toBeGreaterThan(1);
  for (const gap of gaps)
    for (const face of faces)
      expect(gap.y >= face.bottom - 0.5 || gap.bottom <= face.y + 0.5).toBe(true);
  if (isPhone(page)) {
    // 1日の帯でも、完了したものを、残っているものと分けて出す
    await showView(page, 'やりたいこと');
    await expect(page.locator('.strip-done')).toHaveCount(1);
    await expect(page.locator('.strip-task')).toHaveCount(1);
    await showView(page, '今日やること');
  }
  await check(page, '洗濯').click();
  await expect(check(page, '洗濯')).not.toBeChecked();
});

test('R14: 確定はどの画面でも分かり、開き直しても残る。引いても動かず、理由が出る', async ({
  page,
}) => {
  await openChosen(page, ['洗濯 60分', '読書 60分']);
  await page.getByRole('button', { name: '予定を確定' }).click();
  await page.reload();
  if (isPhone(page)) await expect(verdict(page)).toContainText('・予定は確定済み');
  await showView(page, '今日やること');
  await expect(page.locator('.lock-bar')).toContainText('確定済み');
  await settled(page);

  const hold = await grab(page, handle(page, '読書'));
  await hold.move(60);
  await expect(toast(page)).toContainText(REASON);
  await hold.release();
  await settled(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(handle(page, '読書')).toContainText('13:00');

  // 1時間たっても、ほかを完了にしても動かない
  await page.clock.runFor(60 * 60_000);
  await check(page, '洗濯').click();
  await expect(handle(page, '読書')).toContainText('13:00');
  // 時刻を押して入れれば、変えられる
  await handle(page, '読書').click();
  await timeInput(page).fill('15:00');
  await page.keyboard.press('Enter');
  await expect(handle(page, '読書')).toContainText('15:00');
  await expect(page.locator('.lock-bar')).toContainText('確定済み');
});

test('R14: 確定したタブと、別のタブで同時に変えても、確定した時刻は動かない', async ({
  page,
  context,
}) => {
  await openChosen(page, ['洗濯 60分', '読書 60分']);
  await showView(page, 'やりたいこと');
  await textField(page).fill('散歩 5分');
  await page.keyboard.press('Enter');
  const other = await context.newPage();
  await other.goto('./');
  await showView(page, '今日やること');
  await Promise.all([
    page.getByRole('button', { name: '予定を確定' }).click(),
    pick(other, '洗濯').click(),
  ]);
  await expect(block(page, '洗濯')).toHaveCount(0);
  await pick(other, '散歩').click();
  await showView(other, '今日やること');
  for (const tab of [page, other]) {
    await expect(tab.locator('.lock-bar')).toContainText('確定済み');
    await expect(handle(tab, '散歩')).toBeVisible();
  }
  const times = (tab: Page) => tab.locator('.handle').allTextContents();
  expect(await times(other)).toEqual(await times(page));
});

test('R12: キーボードだけで、時刻を変える、完了、確定、解除、元に戻すができる', async ({
  page,
}) => {
  await openChosen(page, ['洗濯 60分', '読書 60分']);
  const { keyboard } = page;
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((part) => part === document.activeElement)) return;
      await keyboard.press('Tab');
    }
    throw new Error('Tab で届かない');
  };
  await tabTo(page.getByRole('button', { name: '予定を確定' }));
  await keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '確定を解除' })).toBeFocused();
  await tabTo(handle(page, '洗濯'));
  await keyboard.press('ArrowDown');
  await expect(toast(page)).toContainText(REASON);
  await keyboard.press('Enter');
  await expect(timeInput(page)).toBeFocused();
  await timeInput(page).fill('16:00');
  await keyboard.press('Enter');
  await expect(handle(page, '洗濯')).toContainText('16:00');
  await expect(handle(page, '洗濯')).toBeFocused();
  await tabTo(check(page, '洗濯'));
  await keyboard.press('Space');
  await expect(check(page, '洗濯')).toBeChecked();
  await expect(check(page, '洗濯')).toBeFocused();
  await keyboard.press('Space');
  await expect(check(page, '洗濯')).not.toBeChecked();
  await page.getByRole('button', { name: '確定を解除' }).focus();
  await keyboard.press('Space');
  await tabTo(toast(page).getByRole('button', { name: '元に戻す' }));
  await keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '確定を解除' })).toBeFocused();
});

test('書いた項目は、画面を切り替えたり選び直したりしても、もう光らない', async ({ page }) => {
  await openWithEvents(page, DAY);
  await textField(page).fill('洗濯 40分');
  await page.keyboard.press('Enter');
  await expect(page.locator('.row.new')).toHaveCount(1);
  await showView(page, '今日やること');
  await showView(page, 'やりたいこと');
  await pick(page, '洗濯').click();
  await showView(page, '今日やること');
  await expect(block(page, '洗濯')).toBeVisible();
  await expect(page.locator('.new')).toHaveCount(0);
});

test('見ている時刻は、完了や確定をしても、判定の高さが変わっても動かない', async ({ page }) => {
  await openChosen(page, ['洗濯 60分', '読書 2時間', '片づけ 60分']);
  await page.evaluate(() => {
    const today = document.querySelector('.today');
    if (today) today.scrollTop = 420;
    document.documentElement.scrollTop = 420;
  });
  const hour = page.locator('.hour').filter({ hasText: '18:00' });
  const y = (await boxOf(hour)).y;
  await page.getByRole('button', { name: '予定を確定' }).click();
  expect(Math.abs((await boxOf(hour)).y - y)).toBeLessThan(1.5);
  await check(page, '片づけ').click();
  await settled(page);
  expect(Math.abs((await boxOf(hour)).y - y)).toBeLessThan(1.5);
});

test('R12: 200件あっても、完了と矢印キーに、すぐに応える', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await openWithItems(page, 200);
  for (const name of ['項目1', '項目2', '項目4', '項目5']) await pick(page, name).click();
  await showView(page, '今日やること');
  for (const id of ['done-seed-1', 'lock']) {
    const took = await page.evaluate(async (id) => {
      const start = performance.now();
      document.getElementById(id)?.click();
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      return performance.now() - start;
    }, id);
    expect(took).toBeLessThan(200);
  }
  await expect(page.locator('.lock-bar')).toContainText('確定済み1/4 完了');
  await showView(page, 'やりたいこと');
  await expect(rows(page).first()).toContainText('完了');
});

for (const { width, height, insets } of LANDSCAPE) {
  test.describe(`切り欠きのある${width}×${height}px`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(({ page }) => setInsets(page, insets));

    test('R5: 左の時刻を引くと、引いた分だけ動く。引いた後も、切り欠きに重ならない', async ({
      page,
      hasTouch,
    }) => {
      await openChosen(page, ['洗濯 60分']);
      const target = handle(page, '洗濯');
      // 固定した部分に隠れず、下の端にも近くない所まで動かす
      await target.evaluate((el) => {
        const list = document.querySelector('.today');
        const isTwoColumns = window.innerWidth >= 900;
        const top = (isTwoColumns ? list : document.querySelector('.top'))?.getBoundingClientRect();
        const scroller = isTwoColumns ? list : document.documentElement;
        const edge = (isTwoColumns ? top?.top : top?.bottom) ?? 0;
        scroller?.scrollBy(0, el.getBoundingClientRect().top - edge - 4);
      });
      const before = await boxOf(target);
      expect(before.x).toBeGreaterThanOrEqual(insets.left);
      const hold = await grab(page, target, hasTouch);
      // 1時間は66px
      await hold.move(66);
      await expect(target).toContainText('12:00');
      const during = await boxOf(target);
      expect(during.y - before.y).toBeCloseTo(66, 0);
      expect(during.x).toBe(before.x);
      await hold.release();
      await expect(toast(page)).toContainText('「洗濯」を12:00に動かしました');
    });

    test('R5: 重なった予定は、後から置いたほうが右。切り欠きの間に、同じ幅で並ぶ', async ({
      page,
    }) => {
      await openWithEvents(page, [
        { name: '一', start: at(12), minutes: 60 },
        { name: '二', start: at(12, 10), minutes: 60 },
        { name: '三', start: at(12, 20), minutes: 60 },
      ]);
      await showView(page, '今日やること');
      const [one, two, three] = [
        await boxOf(block(page, '一')),
        await boxOf(block(page, '二')),
        await boxOf(block(page, '三')),
      ];
      expect(one.x).toBeGreaterThanOrEqual(insets.left);
      expect(two.x).toBeGreaterThanOrEqual(one.right - 1);
      expect(three.x).toBeGreaterThanOrEqual(two.right - 1);
      expect(three.right).toBeLessThanOrEqual(width - insets.right);
      expect(two.width).toBeCloseTo(one.width, 0);
      expect(three.width).toBeCloseTo(one.width, 0);
    });

    test('R12: 見ている時刻より前に予定が増えても、見ている時刻は同じ高さに残る', async ({
      page,
      context,
    }) => {
      await openWithEvents(page, DAY);
      await showView(page, '今日やること');
      await page.evaluate(() => {
        const scroller =
          window.innerWidth < 900 ? document.documentElement : document.querySelector('.today');
        if (scroller) scroller.scrollTop = 420;
      });
      const line = page.locator('.hour', { hasText: '17:00' });
      const before = (await boxOf(line)).y;
      const other = await context.newPage();
      await other.goto('./');
      await textField(other).fill('短い 11:00-11:05');
      await other.keyboard.press('Enter');
      await textField(other).fill('短い2 11:05-11:10');
      await other.keyboard.press('Enter');
      await expect(blocks(page)).toHaveCount(4);
      // スクロールの位置は1px単位なので、2件分の端数が出る
      expect(Math.abs((await boxOf(line)).y - before)).toBeLessThan(1.5);
      expect(await scrollTop(page)).not.toBe(420);
    });
  });
}
