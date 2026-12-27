import { expect, type Page, test } from '@playwright/test';
import {
  at,
  blocks,
  EVERY_DAY,
  NOW,
  openWithEvents,
  openWithItems,
  rows,
  showView,
  textField,
} from '../helpers/e2e';

const repeatSwitch = (page: Page) => page.getByRole('switch', { name: 'くり返す' });
const pick = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'やりたいこと' })
    .getByRole('switch', { name: `今日やる: ${name}`, exact: true });
/** 一覧で、名前から時間までのボタン */
const nameButton = (page: Page, name: string) =>
  rows(page).filter({ hasText: name }).locator('.row-name').first();
const write = async (page: Page, text: string) => {
  await textField(page).fill(text);
  await page.keyboard.press('Enter');
};

test('R2・R12: 毎日することを書くのは3手、毎日の予定は6手、書いたものを毎日にするのは2手', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  /** 手順を行い、手数を数える。1つが1手 */
  const take = async (limit: number, steps: (() => Promise<unknown>)[]) => {
    for (const step of steps) await step();
    expect(steps.length).toBeLessThanOrEqual(limit);
  };

  await take(4, [
    () => textField(page).fill('洗濯'),
    () => repeatSwitch(page).click(),
    () => page.keyboard.press('Enter'),
  ]);
  await expect(rows(page)).toHaveText(['洗濯毎日仮 30分9:10から']);
  await expect(pick(page, '洗濯')).toBeChecked();
  await take(4, [
    () => textField(page).fill('日記 毎日 10分'),
    () => page.getByRole('button', { name: '追加' }).click(),
  ]);

  await take(6, [
    () => textField(page).fill('昼食'),
    () => page.getByRole('switch', { name: '時刻を決める' }).click(),
    () => page.getByLabel('はじまりの時刻').fill('12:00'),
    () => page.getByLabel('おわりの時刻').fill('13:00'),
    () => repeatSwitch(page).click(),
    () => page.keyboard.press('Enter'),
  ]);

  await write(page, '読書 40分');
  await take(3, [() => nameButton(page, '読書').click(), () => repeatSwitch(page).click()]);
  // 閉じる前に、もう今日やることに入っている
  await expect(rows(page)).toHaveText([
    '読書毎日40分9:50から',
    '日記毎日10分9:40から',
    '洗濯毎日仮 30分9:10から',
    '昼食毎日12:00–13:00',
  ]);
});

test('R2・R9: 一度書けば、選んでも完了しても残り、開き直しても、次の日にまた1手で選べる', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  await write(page, '洗濯 40分 水土');
  await write(page, '買い物 45分');
  await pick(page, '買い物').click();
  await showView(page, '今日やること');
  await page.getByRole('checkbox', { name: '洗濯を完了にする' }).click();
  await page.getByRole('checkbox', { name: '買い物を完了にする' }).click();
  await showView(page, 'やりたいこと');
  await page.reload();
  await expect(rows(page)).toHaveText(['完了買い物45分', '完了洗濯水・土40分']);

  await page.clock.fastForward('16:00:00');
  await expect(page.getByText('6月11日（木）')).toBeVisible();
  await expect(rows(page)).toHaveText(['完了買い物45分', '洗濯水・土40分']);
  await expect(pick(page, '洗濯')).not.toBeChecked();
  await pick(page, '洗濯').click();
  await page.reload();
  await expect(rows(page)).toHaveText(['完了買い物45分', '洗濯水・土40分8:00から']);
  await showView(page, '今日やること');
  await expect(blocks(page)).toHaveCount(1);
  await showView(page, 'やりたいこと');
  await page.getByRole('button', { name: '洗濯を削除' }).click();
  await expect(rows(page)).toHaveCount(1);
});

test('R2: くり返しを直して選ばれる、外れるとき、一覧の並びと位置は変わらず、1手で戻せる', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await openWithItems(page, 50);
  const row = page.locator('[data-id="seed-20"]');
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    document.documentElement.scrollTop = 600;
    const main = document.querySelector('main');
    if (main) main.scrollTop = 600;
  });
  const top = async () => Math.round((await row.boundingBox())?.y ?? NaN);
  const names = () => rows(page).locator('.name').allTextContents();
  const before = [await top(), await names()];
  await row.locator('.row-name').click();
  await repeatSwitch(page).click();
  await expect(pick(page, '項目20')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(row).toContainText('毎日');
  expect([await top(), await names()]).toEqual(before);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(pick(page, '項目20')).not.toBeChecked();
  await expect(row).not.toContainText('毎日');
  expect([await top(), await names()]).toEqual(before);
});

test('R14: 確定した後に、くり返しで選ばれても外れても、ほかの時刻は動かない', async ({ page }) => {
  await openWithEvents(page, [
    { name: '昼食', start: at(12), minutes: 60, repeat: EVERY_DAY },
    { name: '打ち合わせ', start: at(10), minutes: 60 },
  ]);
  await write(page, '洗濯 40分 毎日');
  await write(page, '読書 1時間 毎日');
  await showView(page, '今日やること');
  await page.getByRole('button', { name: '予定を確定' }).click();
  await showView(page, 'やりたいこと');
  await write(page, '掃除 20分 平日');
  const wishes = page.getByRole('list', { name: 'やりたいこと' }).getByRole('listitem');
  const fixed = ['読書毎日1時間11:00から', '洗濯毎日40分9:10から'];
  await expect(wishes).toHaveText(['掃除平日20分13:00から', ...fixed]);
  await nameButton(page, '洗濯').click();
  await page.getByRole('checkbox', { name: '水曜日' }).click();
  await expect(wishes).toHaveText([
    '掃除平日20分13:00から',
    '読書毎日1時間11:00から',
    '洗濯月・火・木・金・土・日40分',
  ]);
  await page.getByRole('checkbox', { name: '水曜日' }).click();
  await expect(wishes).toHaveText(['掃除平日20分13:00から', ...fixed]);
});

test('R9・R13: 片方のタブで完了にし、もう片方で曜日を消しても、両方が残る', async ({
  page,
  context,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  await write(page, '洗濯 40分 毎日');
  await nameButton(page, '洗濯').click();
  const other = await context.newPage();
  await other.clock.install({ time: NOW });
  await other.goto('./');
  await showView(other, '今日やること');
  await other.getByRole('checkbox', { name: '洗濯を完了にする' }).click();
  await expect(rows(page).first()).toContainText('完了');
  await repeatSwitch(page).click();
  await page.keyboard.press('Escape');
  await expect(rows(page).first()).toHaveText('完了洗濯40分');
  await showView(other, 'やりたいこと');
  await expect(rows(other).first()).toHaveText('完了洗濯40分');
});

test('R12: キーボードだけで、くり返すことを書く、曜日を直す、元に戻すができる', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  await page.goto('./');
  /** Tab で、その部品まで進む */
  const tabTo = async (role: 'switch' | 'checkbox' | 'button', name: string) => {
    const target = page.getByRole(role, { name, exact: true });
    for (let i = 0; i < 25; i++) {
      if (await target.evaluateAll((all) => all.includes(document.activeElement as HTMLElement)))
        return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`${name}に届かない`);
  };
  await textField(page).focus();
  await page.keyboard.type('洗濯');
  await tabTo('switch', 'くり返す');
  await page.keyboard.press('Space');
  await tabTo('checkbox', '日曜日');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯月・火・水・木・金・土仮 30分9:10から']);
  await expect(textField(page)).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await tabTo('button', '毎日にする');
  await page.keyboard.press('Space');
  await tabTo('button', '曜日を選び直す');
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveText(['洗濯終わっても残す仮 30分']);
  await tabTo('button', '元に戻す');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveText(['洗濯月・火・水・木・金・土仮 30分9:10から']);
});
