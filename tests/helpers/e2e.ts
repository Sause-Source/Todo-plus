import type { Page } from '@playwright/test';

export const textField = (page: Page) => page.getByRole('textbox', { name: 'やりたいことを書く' });
export const timeField = (page: Page) => page.getByRole('textbox', { name: 'かかる時間（分）' });
export const rows = (page: Page) => page.getByRole('main').getByRole('listitem');

/** 40文字の名前 */
export const LONG_NAME =
  '来月の旅行のために切符と宿と持ち物を調べて家族に相談してから予約する件のまとめ書き';

/** `count` 件を書いた状態で開く。名前は、上から「項目1」「項目2」… */
export async function openWithItems(page: Page, count: number) {
  await page.goto('/');
  await page.evaluate(
    ({ count, longName }) => {
      const items = Array.from({ length: count }, (_, i) => ({
        id: `seed-${i + 1}`,
        createdAt: 1000 - i,
        content: {
          at: 1000 - i,
          name: i === 2 ? longName : `項目${i + 1}`,
          minutes: i === 2 ? 1410 : 40,
          estimated: i % 2 === 1,
        },
      }));
      localStorage.setItem('todo-plus', JSON.stringify({ version: 1, items, deleted: {} }));
    },
    { count, longName: LONG_NAME },
  );
  await page.reload();
}

/** 見えている高さだけを縮める。スマホでキーボードが出たときの、ブラウザの動き */
export async function showKeyboard(page: Page, visibleHeight: number) {
  await page.evaluate((height) => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('visualViewport がない');
    Object.defineProperty(viewport, 'height', { configurable: true, get: () => height });
    viewport.dispatchEvent(new Event('resize'));
  }, visibleHeight);
}
