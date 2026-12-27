import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  at,
  blocks,
  EVERY_DAY,
  isPhone,
  LONG_NAME,
  NOW,
  openWithEvents,
  openWithItems,
  rows,
  type SeedEvent,
  showView,
  textField,
} from '../helpers/e2e';

const DAY: SeedEvent[] = [
  { name: '打ち合わせ', start: at(10), minutes: 60, repeat: EVERY_DAY },
  { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
  { name: '荷物の受け取り', start: at(15), minutes: 30 },
];

const verdict = (page: Page) => page.getByRole('region', { name: '今日中に終わるか' });
const pick = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'やりたいこと' })
    .getByRole('switch', { name: `今日やる: ${name}`, exact: true });
const write = async (page: Page, ...texts: string[]) => {
  for (const text of texts) {
    await textField(page).fill(text);
    await page.keyboard.press('Enter');
  }
};
const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('見えていない');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
};
type Box = Awaited<ReturnType<typeof boxOf>>;
const isOverlapping = (a: Box, b: Box) =>
  a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5;
/** 文章の中の「1時間30分」を、分で返す */
const minutesIn = (text: string) =>
  Number(/(\d+)時間/.exec(text)?.[1] ?? 0) * 60 + Number(/(\d+)分/.exec(text)?.[1] ?? 0);

test('R4・R12: 5件書いて3件選び、収まるか分かるまで13手。思いついて選ぶまで3手', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  let steps = 0;
  for (const text of ['洗濯 40分', '読書 1h', '買い物', '掃除', '散歩']) {
    await textField(page).fill(text);
    await page.keyboard.press('Enter');
    steps += 2;
  }
  await pick(page, '散歩').click();
  steps++;
  await expect(pick(page, '散歩')).toBeChecked();
  for (const name of ['読書', '洗濯']) {
    await pick(page, name).click();
    steps++;
  }
  expect(steps).toBe(13);
  await expect(verdict(page)).toBeInViewport({ ratio: 1 });
  await expect(verdict(page)).toContainText('今日中に収まります');
  await expect(verdict(page)).toContainText('空き 10時間40分（1件は仮の30分で計算）');

  await page.reload();
  await expect(pick(page, '散歩')).toBeChecked();
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveText([/散歩仮 30分/, /読書1時間/, /洗濯40分/]);
});

test('R4: 50件の途中で、選ぶ、外すを10回くり返しても、並び、高さ、位置が変わらない', async ({
  page,
}) => {
  await openWithEvents(page, DAY, { plain: 50 });
  const layout = () =>
    page.locator('.row').evaluateAll((all) =>
      all.map((row) => {
        const { top, height } = row.getBoundingClientRect();
        return [(row as HTMLElement).dataset.id, top, height];
      }),
    );
  // 2回目は、40文字の名前の行（seed-3）を入れる
  for (const [top, ids] of [
    [600, ['seed-15', 'seed-17', 'seed-19', 'seed-18', 'seed-16']],
    [30, ['seed-5', 'seed-6', 'seed-3', 'seed-7', 'seed-8']],
  ] as const) {
    await page.evaluate((y) => {
      for (const el of [document.documentElement, document.querySelector('.list')])
        if (el) el.scrollTop = y;
    }, top);
    const before = await layout();
    expect(before[0]?.[1]).toBeLessThan(isPhone(page) ? 128 : 140);
    for (let i = 0; i < 10; i++) {
      await page.locator(`#choose-${ids[i % ids.length]}`).click();
      expect(await layout(), `${top}、${i + 1}回目`).toEqual(before);
      await expect(verdict(page)).toBeInViewport({ ratio: 1 });
    }
  }
  expect(await page.locator('.row.chosen').count()).toBe(0);
});

test('R4・R6: 入らないものと、外せば収まるものが分かり、1手で外せる', async ({ page }) => {
  await openWithEvents(page, DAY);
  await write(page, '散歩 40分', '大そうじ 6時間', '映画 3時間');
  await pick(page, '大そうじ').click();
  // 選ぶ前に分かる
  await expect(rows(page).first()).toHaveText('映画3時間入らない');
  await pick(page, '散歩').click();
  await pick(page, '映画').click();
  await expect(verdict(page)).toContainText('今日中に入りきりません');
  if (isPhone(page)) {
    await expect(verdict(page)).toContainText('「映画」3時間を外すと収まります');
    await expect(verdict(page).getByRole('listitem')).toHaveCount(0);
    await expect(page.locator('.strip')).toBeInViewport({ ratio: 1 });
    await showView(page, '今日やること');
  }
  await expect(page.locator('.strip')).toHaveCount(0);
  await expect(verdict(page).getByRole('listitem')).toHaveText(['映画3時間・外すと収まります外す']);
  await verdict(page).getByRole('button', { name: '映画を今日から外す' }).click();
  await expect(verdict(page)).toContainText('今日中に収まります');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(verdict(page)).toContainText('今日中に入りきりません');
  await expect(page.getByRole('button', { name: '映画を今日から外す' })).toBeFocused();
});

test('入らないものが4件以上なら、判定の中でスクロールする', async ({ page }) => {
  await openWithEvents(page, []);
  await write(page, ...Array.from({ length: 6 }, (_, i) => `長い${i + 1} 13時間`));
  for (let i = 1; i <= 6; i++) await pick(page, `長い${i}`).click();
  await showView(page, '今日やること');
  const list = page.getByRole('list', { name: '入らないもの' });
  expect((await boxOf(list)).height).toBeLessThanOrEqual(154);
  const last = page.getByRole('button', { name: '長い6を今日から外す' }).first();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(verdict(page)).toContainText('入らない6件を外すと収まります');
});

test('判定の高さが変わっても、時間割で見ている時刻は同じ高さに残る', async ({ page }) => {
  await openWithEvents(page, DAY);
  await write(page, '大そうじ 13時間', '映画 12時間');
  await showView(page, '今日やること');
  const scroller = () =>
    page.evaluate(
      (phone) =>
        (phone ? document.documentElement : document.querySelector('.today'))?.scrollTop ?? 0,
      isPhone(page),
    );
  await page.evaluate(() => {
    document.documentElement.scrollTop = 420;
    const today = document.querySelector('.today');
    if (today) today.scrollTop = 420;
  });
  expect(await scroller()).toBeGreaterThan(200);
  const line = page.locator('.hour', { has: page.getByText('17:00', { exact: true }) });
  const before = (await boxOf(line)).y;
  const height = (await boxOf(verdict(page))).height;
  // 触っていない所から変える。スマホでは、別のタブで選ぶ
  const other = await page.context().newPage();
  await other.goto('./');
  await pick(other, '大そうじ').click();
  await pick(other, '映画').click();
  await expect(verdict(page)).toContainText('入らない2件');
  expect((await boxOf(verdict(page))).height).toBeGreaterThan(height + 80);
  expect((await boxOf(line)).y).toBeCloseTo(before, 0);
  await pick(other, '大そうじ').click();
  await pick(other, '映画').click();
  await expect(verdict(page)).toContainText('まだ何も選んでいません');
  expect((await boxOf(line)).y).toBeCloseTo(before, 0);
});

test('時間割の一番下を見ていて、スクロールの知らせが届く前に描き直しても、見ている時刻がずれない', async ({
  page,
}) => {
  await openWithEvents(page, [
    { name: '打ち合わせ', start: at(8, 40), minutes: 75, repeat: EVERY_DAY },
    { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
    { name: '荷物の受け取り', start: at(17), minutes: 240 },
  ]);
  await write(page, '大そうじ 13時間', '映画 12時間');
  await showView(page, '今日やること');
  /** 一番下まで動かした後の、時間割の位置 */
  const scrolled = (toEnd = false) =>
    page.evaluate(
      ([phone, toEnd]) => {
        const scroller = phone ? document.documentElement : document.querySelector('.today');
        if (scroller && toEnd) scroller.scrollTop = scroller.scrollHeight;
        return Math.round(scroller?.scrollTop ?? NaN);
      },
      [isPhone(page), toEnd] as const,
    );
  const start = await scrolled(true);
  expect(start).toBeGreaterThan(100);
  // まれにしか起きない順番を、いつも起こす
  await page.evaluate(() =>
    window.addEventListener('scroll', (event) => event.stopImmediatePropagation(), true),
  );
  const line = blocks(page).filter({ hasText: '荷物の受け取り' });
  const before = (await boxOf(line)).y;
  const other = await page.context().newPage();
  await other.goto('./');
  for (const [name, text] of [
    ['大そうじ', '大そうじ13時間・外すと収まります'],
    ['映画', '入らない2件'],
    ['大そうじ', '映画12時間・外すと収まります'],
    ['映画', 'まだ何も選んでいません'],
  ] as const) {
    await pick(other, name).click();
    await expect(verdict(page)).toContainText(text);
    expect((await boxOf(line)).y, `${name}、${text}`).toBeCloseTo(before, 0);
  }
  expect(await scrolled()).toBe(start);
});

test('PC で選ぶと、時間割のその項目が見える所まで動く。見えていれば動かない', async ({ page }) => {
  test.skip(isPhone(page), 'スマホでは、一覧と時間割を同時に出さない');
  await openWithEvents(page, DAY);
  await write(page, '散歩 30分', '読書 5時間', '洗濯 30分');
  const top = () => page.locator('.today').evaluate((today) => today.scrollTop);
  await pick(page, '洗濯').click();
  expect(await top()).toBe(0);
  await pick(page, '読書').click();
  await expect(blocks(page).filter({ hasText: '読書' })).toContainText('外す');
  const today = await boxOf(page.locator('.today'));
  const block = await boxOf(blocks(page).filter({ hasText: '読書' }));
  expect(await top()).toBeGreaterThan(0);
  expect(block.y).toBeGreaterThanOrEqual(today.y);
  expect(block.bottom).toBeLessThanOrEqual(today.bottom);
});

test('R6: 触らずに時間が過ぎると、判定が変わる。1手で並べ直し、1手で戻せる', async ({ page }) => {
  await openWithEvents(page, DAY);
  await write(page, '洗濯 40分');
  await pick(page, '洗濯').click();
  await expect(verdict(page)).toContainText('空き 9時間40分');
  await page.clock.runFor(60_000);
  await expect(verdict(page)).toContainText('空き 9時間40分');
  await page.clock.runFor(40 * 60_000);
  await expect(verdict(page)).toContainText('1件が時間を過ぎています');
  await expect(rows(page).first()).toHaveText('洗濯40分過ぎました');
  await page.getByRole('button', { name: 'いまから並べ直す' }).click();
  await expect(rows(page).first()).toHaveText('洗濯40分11:00から');
  await expect(verdict(page)).toContainText('今日中に収まります');
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toHaveText('洗濯40分過ぎました');
});

test('時間割の「空き」の合計が、判定の「空き」と同じ。文字は、項目の面と重ならない', async ({
  page,
}) => {
  await openWithEvents(page, DAY);
  await write(page, '洗濯 40分', '読書 1h', '買い物 45分', '散歩 20分');
  for (const name of ['読書', '洗濯', '買い物', '散歩']) await pick(page, name).click();
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveCount(7);
  await page.waitForTimeout(300);
  const gaps = page.locator('.gap');
  const total = (await gaps.allTextContents()).reduce((sum, text) => sum + minutesIn(text), 0);
  // 15分より短い空きは、文字を出さない。9:10からの40分と20分の後に、10:00まで空きはない
  const shown = await verdict(page).locator('p').textContent();
  expect(minutesIn(shown ?? '') - total).toBeLessThan(15);
  expect(total).toBeGreaterThan(300);
  const faces = await Promise.all((await blocks(page).all()).map(boxOf));
  for (const gap of await page.locator('.gap span').all()) {
    const box = await boxOf(gap);
    for (const face of faces) expect(isOverlapping(box, face)).toBe(false);
  }
});

test('短いタスクや、重なったタスクでも、名前、状態、「外す」が面に収まる', async ({ page }) => {
  await openWithEvents(page, []);
  await write(page, `${LONG_NAME} 5分`, '薬 1分', '部屋の片づけ 60分');
  for (const name of ['部屋の片づけ', '薬', LONG_NAME]) await pick(page, name).click();
  await page.clock.setSystemTime(new Date(2026, 5, 10, 9, 20));
  await write(page, '来客 9:25-9:40', '電話 9:25-9:35');
  await showView(page, '今日やること');
  const check = async () => {
    await page.waitForTimeout(300);
    const all = await blocks(page).all();
    const faces = await Promise.all(all.map(boxOf));
    for (const [i, block] of all.entries()) {
      const face = faces[i] as Box;
      for (const part of await block.locator('.name, .block-meta > span, .skip').all()) {
        const box = await boxOf(part);
        expect(box.bottom).toBeLessThanOrEqual(face.bottom + 1);
        expect(box.right).toBeLessThanOrEqual(face.right + 0.5);
      }
      for (const other of faces) if (other !== face) expect(isOverlapping(face, other)).toBe(false);
    }
  };
  await expect(blocks(page).filter({ hasText: '重なり' })).toHaveCount(1);
  await check();
  await page.clock.setSystemTime(new Date(2026, 5, 10, 10, 50));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(blocks(page).filter({ hasText: '時間を過ぎました' })).toHaveCount(3);
  await check();
});

test('R9: 2つのタブで同時に選んでも、両方が選ばれ、重ならない。書き込みは続かない', async ({
  page,
  context,
}) => {
  await openWithEvents(page, DAY);
  await write(page, '洗濯 40分', '読書 30分');
  const other = await context.newPage();
  await other.goto('./');
  await Promise.all([pick(page, '洗濯').click(), pick(other, '読書').click()]);
  for (const tab of [page, other]) {
    await expect(pick(tab, '洗濯')).toBeChecked();
    await expect(pick(tab, '読書')).toBeChecked();
    await expect(verdict(tab)).toContainText('今日中に収まります');
  }
  const starts = await rows(page).locator('.note').allTextContents();
  expect(new Set(starts).size).toBe(2);
  expect(await rows(other).locator('.note').allTextContents()).toEqual(starts);

  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...args) {
      document.title += '書いた';
      original.apply(this, args);
    };
  });
  await page.waitForTimeout(500);
  await expect(page).not.toHaveTitle(/書いた/);
});

test('R4: 日付が変わると、選んだまま、いまから後に並び直る', async ({ page }) => {
  await openWithEvents(page, DAY, { now: new Date(2026, 5, 10, 20) });
  await write(page, '洗濯 40分');
  await pick(page, '洗濯').click();
  await expect(rows(page).first()).toHaveText('洗濯40分20:00から');
  await page.clock.fastForward('11:30:00');
  await expect(page.getByText('6月11日（木）')).toBeVisible();
  await expect(rows(page).first()).toHaveText('洗濯40分8:00から');
  await expect(verdict(page)).toContainText('今日中に収まります');
});

test('R1・R12: 書いている途中に、もう書いてあるものを選べる。スマホでは判定が見える', async ({
  page,
}) => {
  await openWithEvents(page, []);
  await write(page, '夜の買い物 45分', '洗濯');
  await textField(page).fill('買い物');
  await page
    .getByRole('list', { name: 'もう書いてあるもの' })
    .getByRole('switch', { name: '今日やる: 夜の買い物' })
    .click();
  await expect(verdict(page)).toBeInViewport({ ratio: 1 });
  await expect(verdict(page)).toContainText('空き 12時間5分');
  await expect(textField(page)).toHaveValue('');
  await expect(isPhone(page) ? pick(page, '夜の買い物') : textField(page)).toBeFocused();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(textField(page)).toHaveValue('買い物');
  await expect(textField(page)).toBeFocused();
  await expect(pick(page, '夜の買い物')).not.toBeChecked();
});

test('スマホで続けて書いた後に選ぶと、キーボードが閉じて、判定が見える', async ({ page }) => {
  test.skip(!isPhone(page), 'PC では、判定がいつも見えている');
  await openWithEvents(page, []);
  await write(page, '洗濯 40分');
  await expect(textField(page)).toBeFocused();
  // iPhone の Safari は、ボタンを押してもフォーカスを移さない
  await pick(page, '洗濯').dispatchEvent('click');
  await expect(textField(page)).not.toBeFocused();
  await expect(verdict(page)).toBeInViewport({ ratio: 1 });
});

test('判定と知らせが一番高いときも、一番下まで動かせば、最後の行と時間割の終わりが隠れない', async ({
  page,
}) => {
  await openWithEvents(page, [], { plain: 20 });
  await write(page, '薬', '電話', ...Array.from({ length: 5 }, (_, i) => `長い${i + 1} 13時間`));
  await pick(page, '電話').click();
  for (let i = 1; i <= 5; i++) await pick(page, `長い${i}`).click();
  const toBottom = () =>
    page.evaluate(() => {
      for (const el of [document.documentElement, ...document.querySelectorAll('.list, .today')])
        el.scrollTop = el.scrollHeight;
    });
  const limit = async () => (await boxOf(page.locator('.toast'))).y;
  await page.getByRole('button', { name: '薬を削除' }).click();
  await toBottom();
  expect((await boxOf(rows(page).last())).bottom).toBeLessThanOrEqual(await limit());
  await showView(page, '今日やること');
  await page.getByRole('button', { name: '電話を今日から外す' }).click();
  await toBottom();
  expect((await boxOf(page.locator('.hour').last())).y).toBeLessThanOrEqual(await limit());
});

test('スマホの「今日やること」に、選んだ件数が付く', async ({ page }) => {
  test.skip(!isPhone(page), 'PC には、画面の切り替えがない');
  await openWithItems(page, 3);
  const tab = page.getByRole('navigation').getByRole('button').last();
  await expect(tab).toHaveText('今日やること');
  await pick(page, '項目1').click();
  await pick(page, '項目2').click();
  await expect(tab).toHaveText('今日やること 2件');
});

test('キーボードだけで、選ぶ、並べ直す、外す、元に戻すができる', async ({ page }) => {
  await openWithEvents(page, []);
  await write(page, '洗濯 40分', '読書 30分');
  const { keyboard } = page;
  await keyboard.press('ArrowDown');
  await keyboard.press('Space');
  await keyboard.press('ArrowDown');
  await keyboard.press('Space');
  await expect(pick(page, '読書')).toBeChecked();
  await expect(pick(page, '洗濯')).toBeChecked();
  await page.clock.runFor(35 * 60_000);
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 25; i++) {
      if (await target.evaluate((part) => part === document.activeElement)) return;
      await keyboard.press('Tab');
    }
    throw new Error('Tab で届かない');
  };
  await tabTo(page.getByRole('button', { name: 'いまから並べ直す' }));
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText([/読書30分9:45から/, /洗濯40分10:15から/]);
  await expect(page.getByRole('button', { name: '元に戻す' })).toBeFocused();
  await keyboard.press('Enter');
  await expect(rows(page).first()).toHaveText(/過ぎました/);
  await expect(page.getByRole('button', { name: 'いまから並べ直す' })).toBeFocused();
});

test('200件あっても、選んですぐに判定が変わる', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await openWithItems(page, 200);
  for (const id of ['seed-1', 'seed-2']) {
    const took = await page.evaluate(async (id) => {
      const start = performance.now();
      document.getElementById(`choose-${id}`)?.click();
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
      return performance.now() - start;
    }, id);
    expect(took).toBeLessThan(200);
  }
  await expect(verdict(page)).toContainText('今日中に収まります');
});
