import { expect, type Page, test } from '@playwright/test';
import {
  at,
  blocks,
  EVERY_DAY,
  isPhone,
  NOW,
  openWithEvents,
  openWithItems,
  rows,
  showKeyboard,
  showView,
  textField,
} from '../helpers/e2e';

const THU = 3;
const notice = (page: Page) => page.getByRole('region', { name: '新しい日' });
const resetButton = (page: Page) => page.getByRole('button', { name: 'リセット', exact: true });
const headerReset = (page: Page) => page.getByRole('button', { name: '今日をリセット' });
const undoButton = (page: Page) => page.getByRole('button', { name: '元に戻す' });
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
const top = async (page: Page, selector: string) =>
  Math.round((await page.locator(selector).boundingBox())?.y ?? NaN);
const scrollList = (page: Page, y: number) =>
  page.evaluate((y) => {
    for (const el of [document.documentElement, document.querySelector('.list')])
      if (el) el.scrollTop = y;
  }, y);
/** 上に固定した部分の下端。PC では、一覧の上端 */
const listTop = (page: Page) =>
  page.evaluate(() => {
    const isPhone = window.innerWidth < 900;
    const box = document.querySelector(isPhone ? '.top' : '.list')?.getBoundingClientRect();
    return (isPhone ? box?.bottom : box?.top) ?? NaN;
  });
/** 水曜の夜に50件ある状態。3件選び、1件はくり返す（木曜も） */
const openAtNight = async (page: Page, now = new Date(2026, 5, 10, 22, 0)) => {
  await page.clock.install({ time: now });
  await openWithItems(page, 50);
  await write(page, '洗濯 40分 木曜');
  for (const name of ['項目1', '項目2']) await pick(page, name).click();
  await page.clock.runFor(11_000);
};

test('R8・R12: 新しい日に2件選んでからリセットは1手。2件とくり返す項目が残り、2回目はくり返す項目だけになる', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  await write(page, '洗濯 40分 平日', '買い物 45分', '読書 1時間', '電話 5分', '手紙 20分');
  await expect(notice(page)).toHaveCount(0);
  for (const name of ['買い物', '電話']) await pick(page, name).click();
  await showView(page, '今日やること');
  await page.getByRole('checkbox', { name: '電話を完了にする' }).click();
  await page.clock.fastForward('23:00:00');
  await expect(notice(page)).toHaveText(
    '新しい日です。リセットすると、前の日に選んだものだけが空になり、くり返す1件が選ばれます。リセット',
  );
  await showView(page, 'やりたいこと');
  for (const name of ['読書', '手紙']) await pick(page, name).click();

  await resetButton(page).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rows(page)).toHaveText([
    '手紙20分9:10から',
    '読書1時間8:10から',
    '買い物45分',
    '洗濯平日40分9:30から',
  ]);
  await expect(page.locator('.toast')).toContainText(
    'リセットしました。完了した1件を片付けました。くり返す1件を選んであります',
  );
  await page.reload();
  await expect(notice(page)).toHaveCount(0);
  await headerReset(page).click();
  await expect(rows(page)).toHaveText([
    '手紙20分',
    '読書1時間',
    '買い物45分',
    '洗濯平日40分8:10から',
  ]);
});

test('R8: 案内が出ても、一覧より上は200px以下で、文が欠けない。選ぶ、外すをくり返しても動かない', async ({
  page,
}) => {
  await openAtNight(page);
  await page.clock.fastForward('11:00:00');
  await expect(notice(page)).toBeVisible();
  expect(await listTop(page)).toBeLessThanOrEqual(200);
  expect(await top(page, '.row >> nth=0')).toBeLessThanOrEqual(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  );
  const layout = () =>
    page.locator('.row, .new-day').evaluateAll((all) =>
      all.map((element) => {
        const { top, height } = element.getBoundingClientRect();
        return [top, height];
      }),
    );
  for (const y of [0, 600]) {
    await scrollList(page, y);
    const before = await layout();
    const names = y ? ['項目15', '項目17'] : ['洗濯', '項目1', '洗濯', '項目4'];
    for (let i = 0; i < 8; i++) {
      await pick(page, names[i % names.length] ?? '').click();
      expect(await layout(), `${y}、${i + 1}回目`).toEqual(before);
    }
  }
  await scrollList(page, 0);
  // くり返す項目を外すと、0件の文になる
  if (await pick(page, '洗濯').isChecked()) await pick(page, '洗濯').click();
  else {
    await pick(page, '洗濯').click();
    await pick(page, '洗濯').click();
  }
  await expect(notice(page)).toContainText('前の日に選んだものだけが空になります。');
  if (!isPhone(page)) return;
  await showView(page, '今日やること');
  expect(await listTop(page)).toBeLessThanOrEqual(200);
});

test('R8: スマホの全角の幅の文字でも、案内の高さが変わらず、一覧より上は200px以下', async ({
  page,
}) => {
  await openAtNight(page);
  await page.addStyleTag({ content: '* { font-family: "MS Gothic", monospace !important; }' });
  await page.clock.fastForward('11:00:00');
  await expect(notice(page)).toContainText('くり返す1件');
  const { width: own, height = 740 } = page.viewportSize() ?? {};
  // スマホの幅では、行の数が変わる幅もあるので、よくある幅を順に見る
  const widths = isPhone(page) ? [360, 375, 390, 412, 430] : [own ?? 1440];
  const heights = async () => {
    const all = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height });
      expect(await listTop(page), `${width}px`).toBeLessThanOrEqual(200);
      all.push((await notice(page).boundingBox())?.height);
    }
    return all;
  };
  const before = await heights();
  // 選んでから外すと、リセットでも入らないので、0件になる
  await pick(page, '洗濯').click();
  await pick(page, '洗濯').click();
  await expect(notice(page)).not.toContainText('くり返す');
  expect(await heights()).toEqual(before);
});

for (const y of [0, 600]) {
  test(`R8: 編集の途中に日付をまたぐと、閉じてから案内が出て、一覧の見ている位置（${y}px）が変わらない`, async ({
    page,
  }) => {
    await openAtNight(page, new Date(2026, 5, 10, 23, 55));
    await scrollList(page, y);
    const row = y ? '[data-id="seed-20"]' : '.row >> nth=0';
    await page.locator(`${row} >> .row-name`).click();
    await page.clock.runFor(6 * 60_000);
    await expect(notice(page)).toHaveCount(0);
    const [before, edge] = [await top(page, row), await listTop(page)];
    await page.keyboard.press('Escape');
    await expect(notice(page)).toBeVisible();
    // 途中を見ていれば、同じ高さに残る。一番上なら、一番上の行が案内に隠れない
    const shift = y ? 0 : (await listTop(page)) - edge;
    expect(Math.abs((await top(page, row)) - before - shift)).toBeLessThanOrEqual(1);
  });
}

test('R8: 一覧の一番下を見ていて、次の日に案内が消えても、見ている行は動かない', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 5, 10, 22, 0) });
  await openWithItems(page, 50);
  await write(page, '洗濯 40分 木曜');
  await page.clock.fastForward('11:00:00');
  // 木曜のくり返しだけで出た案内なので、金曜には消える
  await expect(notice(page)).toBeVisible();
  await scrollList(page, 99_999);
  const row = '[data-id="seed-49"]';
  const before = await top(page, row);
  await page.clock.fastForward('24:00:00');
  await expect(notice(page)).toHaveCount(0);
  expect(Math.abs((await top(page, row)) - before)).toBeLessThanOrEqual(1);
});

test('R8: 案内を出したまま次の日になっても、案内のフォーカスと、一覧の見ている位置が変わらない', async ({
  page,
}) => {
  await openAtNight(page);
  await page.clock.fastForward('11:00:00');
  await resetButton(page).focus();
  const row = '[data-id="seed-20"]';
  for (const y of [30, 99_999]) {
    await scrollList(page, y);
    const before = await top(page, row);
    await page.clock.fastForward('24:00:00');
    await expect(page.locator('.date')).toHaveText(y === 30 ? '6月12日（金）' : '6月13日（土）');
    await expect(notice(page)).toBeVisible();
    expect(Math.abs((await top(page, row)) - before), `${y}px`).toBeLessThanOrEqual(1);
    await expect(resetButton(page)).toBeFocused();
  }
});

test('R8: ほかのタブでリセットすると、案内が消え、見ている行は動かない', async ({
  page,
  context,
}) => {
  await openAtNight(page);
  await page.clock.fastForward('11:00:00');
  await expect(notice(page)).toBeVisible();
  await scrollList(page, 600);
  const row = '[data-id="seed-20"]';
  const before = await top(page, row);
  const other = await context.newPage();
  await other.clock.install({ time: new Date(2026, 5, 11, 9, 0) });
  await other.goto('./');
  await pick(other, '項目4').click();
  await resetButton(other).click();
  await expect(notice(page)).toHaveCount(0);
  expect(Math.abs((await top(page, row)) - before)).toBeLessThanOrEqual(1);
  await expect(pick(page, '項目4')).toBeChecked();
  await expect(pick(page, '洗濯')).toBeChecked();
  await expect(pick(page, '項目1')).not.toBeChecked();
});

test('R8: リセットの後、スマホは一覧の一番上、PC は見ていた一覧と「いま」を出す。元に戻せる', async ({
  page,
}) => {
  // 低い画面では、夜の「いま」が、時間割の先頭から見えない
  if (!isPhone(page)) await page.setViewportSize({ width: 1440, height: 560 });
  await openAtNight(page);
  await page.clock.fastForward('20:00:00');
  await expect(notice(page)).toBeVisible();
  const before = await rows(page).allTextContents();
  await scrollList(page, 600);
  const row = '[data-id="seed-20"]';
  const y = await top(page, row);
  if (isPhone(page)) await showView(page, '今日やること');
  else {
    await page.locator('.today').evaluate((element) => (element.scrollTop = 0));
    await expect(page.locator('.now')).not.toBeInViewport();
  }
  await resetButton(page).click();
  await expect(notice(page)).toHaveCount(0);
  if (isPhone(page)) {
    await expect(page.getByRole('button', { name: 'やりたいこと' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  } else {
    expect(Math.abs((await top(page, row)) - y)).toBeLessThanOrEqual(1);
    await expect(page.locator('.now')).toBeInViewport();
  }
  await undoButton(page).click();
  await expect(notice(page)).toBeVisible();
  await expect(rows(page)).toHaveText(before);
  if (isPhone(page)) {
    // 一番上の行が、案内に隠れない
    expect(await top(page, '.row >> nth=0')).toBeGreaterThanOrEqual((await listTop(page)) - 1);
    await resetButton(page).click();
    await showView(page, '今日やること');
    await expect(page.locator('.now')).toBeInViewport();
  }
});

test('R8: 予定も片付き、外した予定は2回目のリセットで戻る', async ({ page }) => {
  await openWithEvents(page, [
    { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
    { name: '体操', start: at(18), minutes: 60, repeat: [THU] },
    { name: '歯医者', start: at(15), minutes: 30 },
  ]);
  await page.clock.fastForward('23:00:00');
  await showView(page, '今日やること');
  await page.getByRole('button', { name: '体操を今日から外す' }).click();
  await resetButton(page).click();
  await expect(rows(page)).toHaveText([
    /^昼食毎日12:00–13:00$/,
    /^戻す体操毎週木曜18:00–19:00今日は外した$/,
  ]);
  await write(page, '読書 30分');
  await pick(page, '読書').click();
  await headerReset(page).click();
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveCount(2);
});

test('R8: 時刻の欄を開いている途中に日付をまたいでも、閉じるまで案内を出さない', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 5, 10, 9, 10) });
  await page.goto('./');
  await write(page, '洗濯 40分');
  await pick(page, '洗濯').click();
  await showView(page, '今日やること');
  await page.getByRole('button', { name: /^洗濯、.*時刻を変える$/ }).click();
  await page.clock.fastForward('15:00:00');
  await expect(notice(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(notice(page)).toBeVisible();
});

test('R12: キーボードだけで、案内のリセット、2回目のリセット、元に戻すができる', async ({
  page,
}) => {
  await openAtNight(page);
  await page.clock.fastForward('11:00:00');
  await expect(notice(page)).toBeVisible();
  const before = await rows(page).allTextContents();
  // 書く欄の1つ前にある
  await textField(page).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(resetButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(undoButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(resetButton(page)).toBeFocused();
  await expect(rows(page)).toHaveText(before);
  await page.keyboard.press('Space');
  await expect(notice(page)).toHaveCount(0);
  await textField(page).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(headerReset(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toHaveText('洗濯毎週木曜40分9:00から');
});

test('案内が出ていても、↑↓で移った行が隠れず、書く部品のすべてに手が届く', async ({ page }) => {
  await openAtNight(page);
  await page.clock.fastForward('11:00:00');
  await expect(notice(page)).toBeVisible();
  await textField(page).focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp');
  const focused = page.locator('[data-id="seed-9"]').getByRole('switch');
  await expect(focused).toBeFocused();
  expect((await focused.boundingBox())?.y).toBeGreaterThanOrEqual((await listTop(page)) - 1);

  await scrollList(page, 0);
  await textField(page).fill('項目 40分 毎日');
  await showKeyboard(page, 420);
  const parts = page.locator('.add .panel :is(button, input)');
  expect(await parts.count()).toBeGreaterThan(5);
  for (const part of await parts.all()) {
    await part.scrollIntoViewIfNeeded();
    const box = await part.boundingBox();
    expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThanOrEqual(420);
  }
});
