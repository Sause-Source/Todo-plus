import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  at,
  blocks,
  EVERY_DAY,
  isPhone,
  NOW,
  openWithEvents,
  openWithItems,
  rows,
  type SeedEvent,
  showView,
  textField,
  timeField,
} from '../helpers/e2e';

const start = (page: Page) => page.getByLabel('はじまりの時刻');
const end = (page: Page) => page.getByLabel('おわりの時刻');
const clockSwitch = (page: Page) => page.getByRole('switch', { name: '時刻を決める' });
const repeatSwitch = (page: Page) => page.getByRole('switch', { name: 'くり返す' });
const dayStart = (page: Page) => page.getByLabel('1日のはじまり');
const dayEnd = (page: Page) => page.getByLabel('1日のおわり');

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('見えていない');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
};
type Box = Awaited<ReturnType<typeof boxOf>>;
const isOverlapping = (a: Box, b: Box) =>
  a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5;

/** 時間割のスクロールの位置 */
const scrollTop = (page: Page) =>
  page.evaluate(() =>
    Math.max(document.documentElement.scrollTop, document.querySelector('.today')?.scrollTop ?? 0),
  );
const scrollTo = (page: Page, top: number) =>
  page.evaluate((y) => {
    document.documentElement.scrollTop = y;
    const today = document.querySelector('.today');
    if (today) today.scrollTop = y;
  }, top);
const hourLine = (page: Page, hour: string) =>
  page.locator('.hour', { has: page.getByText(hour, { exact: true }) });

const DAY: SeedEvent[] = [
  { name: '打ち合わせ', start: at(10), minutes: 60, repeat: EVERY_DAY },
  { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
  { name: '荷物の受け取り', start: at(15), minutes: 30 },
];

test('R3・R9: 予定を書いて、直して、削除した結果が、開き直しても残る', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');

  // 続けて書く
  await textField(page).fill('朝会 9:30-10:00');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast')).toContainText('「朝会」を今日の9:30に入れました');
  // 部品で決める
  await textField(page).fill('授業');
  await clockSwitch(page).click();
  await start(page).fill('13:00');
  await end(page).fill('14:30');
  await repeatSwitch(page).click();
  await page.getByRole('button', { name: '曜日を選び直す' }).click();
  await page.getByRole('checkbox', { name: '水曜日' }).click();
  await page.getByRole('checkbox', { name: '金曜日' }).click();
  await page.getByRole('button', { name: '追加' }).click();
  await textField(page).fill('英会話 19:00');
  await repeatSwitch(page).click();
  await page.getByRole('button', { name: '曜日を選び直す' }).click();
  await page.getByRole('checkbox', { name: '木曜日' }).click();
  await page.keyboard.press('Enter');

  const list = page.getByRole('list', { name: '時刻の決まった予定' }).getByRole('listitem');
  await expect(list).toHaveText([
    '朝会今日だけ9:30–10:00',
    '授業水・金13:00–14:30',
    '英会話毎週木曜19:00–19:30今日はない',
  ]);

  await page.getByRole('button', { name: /^朝会/ }).first().click();
  await page.getByRole('textbox', { name: '名前' }).fill('朝礼');
  await start(page).fill('09:45');
  await expect(end(page)).toHaveValue('10:15');
  await page.getByRole('button', { name: '閉じる' }).first().click();
  await expect(page.locator('.toast')).toContainText('「朝礼」を直しました');

  await page.reload();
  await expect(list).toHaveText([
    '朝礼今日だけ9:45–10:15',
    '授業水・金13:00–14:30',
    '英会話毎週木曜19:00–19:30今日はない',
  ]);
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveText([/朝礼9:45–10:15/, /授業13:00–14:30/]);
  await showView(page, 'やりたいこと');
  await page.getByRole('button', { name: '授業を削除' }).click();
  await page.reload();
  await expect(list).toHaveCount(2);
});

test('R3・R12: 毎日の予定は、部品だけなら6手で書ける。続けて書けば、時刻は2手', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  const steps = [
    () => textField(page).fill('昼食'),
    () => clockSwitch(page).click(),
    () => start(page).fill('12:00'),
    () => end(page).fill('13:00'),
    () => repeatSwitch(page).click(),
    () => page.keyboard.press('Enter'),
  ];
  for (const step of steps) await step();
  expect(steps.length).toBeLessThanOrEqual(6);
  await expect(rows(page)).toHaveText(['昼食毎日12:00–13:00']);

  await textField(page).fill('夕食 19:00-20:00');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['昼食毎日12:00–13:00', '夕食今日だけ19:00–20:00']);
});

test('R3・R9: 今日だけ外せて、開き直しても外れたまま。戻せて、次の日にはまた出る', async ({
  page,
}) => {
  await openWithEvents(page, DAY);
  await showView(page, '今日やること');
  await page.getByRole('button', { name: '昼食を今日から外す' }).click();
  await expect(blocks(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: '元に戻す' })).toBeFocused();

  await page.reload();
  await expect(rows(page)).toContainText(['打ち合わせ', '今日は外した', '荷物の受け取り']);
  await page.getByRole('button', { name: '昼食を今日に戻す' }).click();
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveCount(3);

  await page.getByRole('button', { name: '昼食を今日から外す' }).click();
  await expect(blocks(page)).toHaveCount(2);
  await page.clock.fastForward('16:00:00');
  await expect(page.getByText('6月11日（木）')).toBeVisible();
  // 荷物の受け取りは、きのうだけの予定
  await expect(blocks(page)).toHaveText([/打ち合わせ/, /昼食/]);
  await showView(page, 'やりたいこと');
  await expect(rows(page).last()).toHaveText('荷物の受け取り6月10日15:00–15:30');
});

test('R5: 重なった予定は、後から置いたほうが右。変え直すと一番右に移る', async ({ page }) => {
  await openWithEvents(page, [{ name: '昼食', start: at(12), minutes: 60 }]);
  for (const text of ['来客 11:30-12:30', '電話 11:25-12:15']) {
    await textField(page).fill(text);
    await page.keyboard.press('Enter');
  }
  await showView(page, '今日やること');

  const order = async () => {
    const found = await Promise.all(
      (await blocks(page).all()).map(async (block) => ({
        name: await block.locator('.name').textContent(),
        box: await boxOf(block),
      })),
    );
    for (const a of found) {
      for (const b of found) if (a !== b) expect(isOverlapping(a.box, b.box)).toBe(false);
    }
    return found.sort((a, b) => a.box.x - b.box.x).map(({ name }) => name);
  };
  await expect.poll(order).toEqual(['昼食', '来客', '電話']);

  await blocks(page)
    .filter({ hasText: '来客' })
    .getByRole('button', { name: /^来客 ?11/ })
    .click();
  await start(page).fill('11:35');
  await page.keyboard.press('Enter');
  await expect.poll(order).toEqual(['昼食', '電話', '来客']);
});

test('R6・R9: 使える時間を変えると、開き直しても残る。使えない値なら、理由が出て変わらない', async ({
  page,
}) => {
  await openWithEvents(page, []);
  await showView(page, '今日やること');
  await expect(page.locator('.gap')).toHaveText('空き 12時間50分');
  await dayEnd(page).fill('20:00');
  await expect(page.locator('.gap')).toHaveText('空き 10時間50分');
  await dayEnd(page).fill('07:00');
  await page.clock.runFor(1000);
  await expect(page.getByRole('alert')).toHaveText('おわりは、はじまりより後の時刻にしてください');
  await expect(page.locator('.gap')).toHaveText('空き 10時間50分');

  await page.reload();
  await showView(page, '今日やること');
  await expect(dayStart(page)).toHaveValue('08:00');
  await expect(dayEnd(page)).toHaveValue('20:00');
});

test('R9: 片方のタブで使える時間を変え、もう片方で書いても、両方が残る', async ({
  page,
  context,
}) => {
  await context.clock.setFixedTime(NOW);
  await page.goto('./');
  const other = await context.newPage();
  await other.goto('./');
  await showView(page, '今日やること');
  await dayEnd(page).fill('20:00');
  await textField(other).fill('洗濯 40分');
  await other.keyboard.press('Enter');
  await expect(rows(other)).toHaveCount(1);
  await showView(other, '今日やること');
  await expect(dayEnd(other)).toHaveValue('20:00');
  await showView(page, 'やりたいこと');
  await expect(rows(page)).toHaveText(['洗濯40分']);
  await page.reload();
  await expect(rows(page)).toHaveText(['洗濯40分']);
  await showView(page, '今日やること');
  await expect(dayEnd(page)).toHaveValue('20:00');
});

/** 「いま」の線と札が、固定した部分にも、ほかの時刻の文字にも隠れずに見えているか */
const expectNowVisible = async (page: Page, time: string) => {
  const line = await boxOf(page.locator('.now'));
  const label = await boxOf(page.locator('.now span'));
  const top = isPhone(page)
    ? (await boxOf(page.locator('.top'))).bottom
    : (await boxOf(page.locator('.today'))).y;
  const bottom = isPhone(page)
    ? (await boxOf(page.locator('.bar'))).y
    : (page.viewportSize()?.height ?? 0);
  expect(label.y, time).toBeGreaterThanOrEqual(top - 0.5);
  expect(label.bottom, time).toBeLessThanOrEqual(bottom + 0.5);
  expect(line.y, time).toBeGreaterThanOrEqual(label.y);
  for (const text of await page.locator('.hour span, .block-time').all()) {
    expect(isOverlapping(label, await boxOf(text)), time).toBe(false);
  }
};

test('R6: 8:00から22:00まで30分ごとに、開いたときに「いま」の線と札が見える', async ({ page }) => {
  test.setTimeout(90_000);
  await openWithEvents(page, DAY, { now: new Date(2026, 5, 10, 8) });
  for (let time = at(8); time <= at(22); time += 30) {
    await page.clock.setSystemTime(new Date(2026, 5, 10, 0, time));
    await page.reload();
    await showView(page, '今日やること');
    await expectNowVisible(page, `${time / 60}時`);
  }
});

test('R6: 触らずに8:00から22:00まで過ぎても、「いま」の線と札が見えている', async ({ page }) => {
  await openWithEvents(page, DAY, { now: new Date(2026, 5, 10, 8) });
  await showView(page, '今日やること');
  for (let time = at(8); time <= at(22); time += 30) {
    await expectNowVisible(page, `${time / 60}時`);
    await page.clock.runFor(30 * 60_000);
  }
});

test('R6: 触らずに1分たつと線が動き、「空き」が1分減る。戻ったときは、すぐに合う', async ({
  page,
}) => {
  await openWithEvents(page, DAY);
  await showView(page, '今日やること');
  const line = page.locator('.now');
  const before = await boxOf(line);
  await expect(page.locator('.gap').first()).toHaveText('空き 50分');
  await page.clock.runFor(60_000);
  await expect(page.locator('.gap').first()).toHaveText('空き 49分');
  expect((await boxOf(line)).y).toBeGreaterThan(before.y + 1);

  // 別のアプリを使っている間は、時計の合図が届かない
  await page.clock.setSystemTime(new Date(2026, 5, 10, 11, 30));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.gap').first()).toHaveText('空き 30分');
  await expectNowVisible(page, '戻った');
});

test('R6: ほかの時刻を見ているときは、時計が進んでも位置が動かない', async ({ page }) => {
  await openWithEvents(page, DAY);
  await showView(page, '今日やること');
  await scrollTo(page, 500);
  const before = await scrollTop(page);
  const line = await boxOf(hourLine(page, '17:00'));
  expect(before).toBeGreaterThan(200);
  await page.clock.runFor(90 * 60_000);
  expect(await scrollTop(page)).toBe(before);
  expect((await boxOf(hourLine(page, '17:00'))).y).toBe(line.y);
});

for (const [when, now, wait, date] of [
  ['1分たっても', NOW, 60_000, '6月10日（水）'],
  ['日付をまたいでも', new Date(2026, 5, 10, 23, 58), 5 * 60_000, '6月11日（木）'],
] as const) {
  test(`R6: 書く途中、直す途中に${when}、文字、カーソル、位置が変わらない`, async ({ page }) => {
    await openWithEvents(page, DAY, { now, plain: 30 });
    const state = () =>
      page.evaluate(() => {
        const input = document.activeElement as HTMLInputElement;
        return {
          label: input.getAttribute('aria-label'),
          value: input.value,
          caret: input.selectionStart,
          page: document.documentElement.scrollTop,
          list: document.querySelector('.list')?.scrollTop,
          today: document.querySelector('.today')?.scrollTop,
        };
      });
    const passes = async () => {
      await page.evaluate(() => {
        document.documentElement.scrollTop = 200;
        for (const el of document.querySelectorAll('.list, .today')) el.scrollTop = 200;
      });
      const before = await state();
      await page.clock.runFor(wait);
      expect(await state()).toEqual(before);
      await expect(page.locator('.date')).toHaveText('6月10日（水）');
    };

    await rows(page).nth(5).getByRole('button').first().click();
    const name = page.getByRole('textbox', { name: '名前' });
    await name.click();
    await name.pressSequentially('とつづき');
    await page.keyboard.press('ArrowLeft');
    await passes();
    await page.keyboard.press('Escape');
    await expect(rows(page).nth(5)).toContainText('とつづき');
    await expect(page.locator('.date')).toHaveText(date);

    if (now !== NOW) return;
    await textField(page).pressSequentially('洗濯 40分');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    await passes();
  });
}

test('R6: 日本語の変換の途中に、1分たっても日付をまたいでも、変換が途切れない', async ({
  page,
}) => {
  await openWithEvents(page, DAY, { now: new Date(2026, 5, 10, 23, 58) });
  await textField(page).click();
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    document.addEventListener('compositionend', () => (document.title = '変換が終わった'));
  });
  await cdp.send('Input.imeSetComposition', {
    text: 'せんたく',
    selectionStart: 4,
    selectionEnd: 4,
  });
  await page.clock.runFor(5 * 60_000);
  await expect(textField(page)).toHaveValue('せんたく');
  await expect(textField(page)).toBeFocused();
  await expect(page).not.toHaveTitle('変換が終わった');
  await cdp.send('Input.insertText', { text: '洗濯' });
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toHaveText('洗濯仮 30分');
  await expect(page.locator('.date')).toHaveText('6月11日（木）');
});

test('R6: 「空き」の文字が、どの予定の面とも重ならない', async ({ page }) => {
  await openWithEvents(page, [
    ...DAY,
    { name: '来客', start: at(12, 30), minutes: 45 },
    { name: '薬', start: at(16), minutes: 5 },
    { name: '電話', start: at(16, 20), minutes: 5 },
  ]);
  await showView(page, '今日やること');
  const gaps = await Promise.all((await page.locator('.gap span').all()).map(boxOf));
  const faces = await Promise.all((await blocks(page).all()).map(boxOf));
  expect(gaps.length).toBeGreaterThan(3);
  for (const gap of gaps) {
    for (const face of faces) expect(isOverlapping(gap, face)).toBe(false);
  }
});

test('短い予定でも、名前と「外す」が面に収まる。項目どうしは重ならない', async ({ page }) => {
  const name = 'とても長い名前の予定'.repeat(4);
  await openWithEvents(
    page,
    [0, 10, 20, 25].map((minute) => ({ name, start: at(13, minute), minutes: 10 })),
  );
  await showView(page, '今日やること');
  const all = await blocks(page).all();
  const faces = await Promise.all(all.map(boxOf));
  for (const [i, block] of all.entries()) {
    const face = faces[i];
    if (!face) throw new Error('面がない');
    for (const part of await block.locator('.name, .block-span, .skip').all()) {
      const box = await boxOf(part);
      expect(box.bottom).toBeLessThanOrEqual(face.bottom + 1);
      expect(box.right).toBeLessThanOrEqual(face.right + 0.5);
    }
    for (const other of faces) if (other !== face) expect(isOverlapping(face, other)).toBe(false);
  }
});

for (const count of [2, 3, 4, 5]) {
  test(`R5: ${count}つ重なっても、名前と時刻がすべて見え、「外す」と重ならない`, async ({
    page,
  }) => {
    await openWithEvents(
      page,
      Array.from({ length: count }, (_, i) => ({
        name: '長めの名前の予定',
        start: at(11, 20 + i * 5),
        minutes: 50,
      })),
    );
    await showView(page, '今日やること');
    await expect(blocks(page)).toHaveCount(count);
    for (const block of await blocks(page).all()) {
      const face = await boxOf(block);
      const button = await boxOf(block.getByRole('button').first());
      const skip = await boxOf(block.getByRole('button', { name: /外す$/ }));
      const times = block.locator('.block-span');
      for (const part of [block.locator('.name'), times]) {
        const box = await boxOf(part);
        expect(box.right).toBeLessThanOrEqual(face.right + 0.5);
        // ボタンの外に出た文字は、切れて見えない
        expect(box.bottom).toBeLessThanOrEqual(button.bottom + 0.5);
        expect(isOverlapping(box, skip)).toBe(false);
        expect(await part.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      }
      // 折り返すのは、1行に入らないほど細いときだけ
      const lines = Math.round((await boxOf(times)).height / 17);
      expect(lines).toBe(isPhone(page) && count > 3 ? 2 : 1);
      expect(skip.bottom).toBeLessThanOrEqual(face.bottom + 0.5);
    }
  });
}

test('見ている時刻より前に予定が増えても、減っても、見ている時刻は同じ高さに残る', async ({
  page,
  context,
}) => {
  await openWithEvents(page, DAY);
  await showView(page, '今日やること');
  await scrollTo(page, 420);
  const line = hourLine(page, '17:00');
  const before = (await boxOf(line)).y;

  const other = await context.newPage();
  await other.goto('./');
  await textField(other).fill('短い予定 9:30-9:35');
  await other.keyboard.press('Enter');
  await expect(blocks(page)).toHaveCount(4);
  await expect.poll(async () => Math.abs((await boxOf(line)).y - before)).toBeLessThan(1.5);

  await other.getByRole('button', { name: '短い予定を削除' }).click();
  await expect(blocks(page)).toHaveCount(3);
  await expect.poll(async () => Math.abs((await boxOf(line)).y - before)).toBeLessThan(1.5);
});

test('キーボードだけで、予定を書く、直す、外す、戻す、元に戻すができる', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  const { keyboard } = page;
  /** 目当ての部品まで Tab で進む */
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 25; i++) {
      if (
        await target.evaluateAll((found) => found.some((part) => part === document.activeElement))
      )
        return;
      await keyboard.press('Tab');
    }
    throw new Error('Tab で届かない');
  };
  await expect(textField(page)).toBeInViewport();
  await tabTo(textField(page));
  await keyboard.insertText('昼食');
  await tabTo(clockSwitch(page));
  await keyboard.press('Space');
  await tabTo(start(page));
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['昼食今日だけ9:10–9:40']);

  await expect(textField(page)).toBeFocused();
  await keyboard.press('ArrowDown');
  await keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '直す' })).toBeVisible();
  await tabTo(repeatSwitch(page));
  await keyboard.press('Space');
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['昼食毎日9:10–9:40']);

  const undo = page.getByRole('button', { name: '元に戻す' });
  if (isPhone(page)) {
    await tabTo(page.getByRole('button', { name: '今日やること' }));
    await keyboard.press('Enter');
  }
  await tabTo(page.getByRole('button', { name: '昼食を今日から外す' }));
  await keyboard.press('Enter');
  await expect(blocks(page)).toHaveCount(0);
  await expect(undo).toBeFocused();
  await keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '昼食を今日から外す' })).toBeFocused();
  await keyboard.press('Enter');
  if (isPhone(page)) {
    await tabTo(page.getByRole('button', { name: 'やりたいこと' }));
    await keyboard.press('Enter');
  }
  await tabTo(page.getByRole('button', { name: '昼食を今日に戻す' }));
  await keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['昼食毎日9:10–9:40']);
});

test('R9: T1 で保存した内容が、予定を書いた後も残る', async ({ page }) => {
  await openWithItems(page, 4);
  const before = await rows(page).allTextContents();
  expect(before).toHaveLength(4);
  await textField(page).fill('朝会 9:30-10:00');
  await page.keyboard.press('Enter');
  await page.reload();
  await expect(rows(page)).toHaveText([...before, '朝会今日だけ9:30–10:00']);
});

test('R12: 200件あっても、予定を書いてすぐ、一覧と時間割に出る', async ({ page }) => {
  const events = Array.from({ length: 40 }, (_, i) => ({
    name: `予定${i + 1}`,
    start: at(8) + i * 20,
    minutes: 30,
    repeat: EVERY_DAY,
  }));
  await openWithEvents(page, events, { plain: 160 });
  await textField(page).fill('朝会 9:30-10:00');
  const took = await page.evaluate(() => {
    const before = performance.now();
    document.querySelector('form')?.requestSubmit();
    // 描き終わるまで待たせる
    document.body.getBoundingClientRect();
    return performance.now() - before;
  });
  await expect(rows(page)).toHaveCount(201);
  expect(took).toBeLessThan(200);
});

test.describe('スマホの2つの画面', () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), 'PC は2列で、切り替えがない'));

  test('切り替えても、前に見ていた位置に戻る', async ({ page }) => {
    await openWithEvents(page, DAY, { plain: 40 });
    const nav = page.getByRole('navigation', { name: '画面の切り替え' });
    await expect(nav.getByRole('button')).toHaveText(['やりたいこと', '今日やること']);
    await expect(nav.locator('[aria-current="page"]')).toHaveText('やりたいこと');
    await page.evaluate(() => window.scrollTo(0, 700));
    await showView(page, '今日やること');
    await expect(nav.locator('[aria-current="page"]')).toHaveText('今日やること');
    await expect(textField(page)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 333));
    await showView(page, 'やりたいこと');
    expect(await scrollTop(page)).toBe(700);
    await showView(page, '今日やること');
    expect(await scrollTop(page)).toBe(333);
  });

  test('書いている間とキーボードが出ている間は、切り替えを隠す', async ({ page }) => {
    await page.goto('./');
    const nav = page.getByRole('navigation');
    await expect(nav).toBeInViewport({ ratio: 1 });
    await textField(page).fill('洗濯');
    await expect(nav).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(nav).toBeVisible();
  });

  test('予定をなぞると、時間割がスクロールする', async ({ page }) => {
    await openWithEvents(page, DAY);
    await showView(page, '今日やること');
    const box = await boxOf(blocks(page).first().getByRole('button').first());
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 60, y: box.y + 20 - y }],
      });
    await touch('touchStart');
    for (let y = 20; y <= 200; y += 20) await touch('touchMove', y);
    await touch('touchEnd');
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(100);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('時間の欄に時刻のない項目を書いても、時間割には出ない', async ({ page }) => {
  await openWithEvents(page, []);
  await textField(page).fill('洗濯');
  await timeField(page).fill('40');
  await page.keyboard.press('Enter');
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveCount(0);
});
