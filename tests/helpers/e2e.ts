import type { Page } from '@playwright/test';

export const textField = (page: Page) => page.getByRole('textbox', { name: 'やりたいことを書く' });
export const timeField = (page: Page) => page.getByRole('textbox', { name: 'かかる時間（分）' });
export const rows = (page: Page) => page.getByRole('main').getByRole('listitem');

/** 40文字の名前 */
export const LONG_NAME =
  '来月の旅行のために切符と宿と持ち物を調べて家族に相談してから予約する件のまとめ書き';

/** `count` 件を書いた状態で開く。名前は、上から「項目1」「項目2」… */
export async function openWithItems(page: Page, count: number) {
  await page.goto('./');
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

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;
/** 確かめるときの「いま」。6月10日の水曜、9:10 */
export const NOW = new Date(2026, 5, 10, 9, 10);
const TODAY = Date.UTC(2026, 5, 10) / 86_400_000;
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const at = (hour: number, minute = 0) => hour * 60 + minute;

export interface SeedEvent {
  name: string;
  start: number;
  minutes: number;
  /** 曜日（月曜が0）。なければ、今日だけの予定 */
  repeat?: number[];
}

/** 予定を、渡した順に置いた状態で開く。`plain` は、下に並べる時刻のない項目の数 */
export async function openWithEvents(
  page: Page,
  events: SeedEvent[],
  { now = NOW, plain = 0 }: { now?: Date; plain?: number } = {},
) {
  await page.clock.install({ time: now });
  await openWithItems(page, plain);
  await page.evaluate(
    ({ events, today }) => {
      const doc = JSON.parse(localStorage.getItem('todo-plus') ?? '') as { items: unknown[] };
      doc.items.push(
        ...events.map((event, i) => ({
          id: `event-${i + 1}`,
          createdAt: 100 - i,
          content: {
            at: i + 1,
            placedAt: i + 1,
            estimated: false,
            ...(event.repeat ? {} : { date: today }),
            ...event,
          },
        })),
      );
      localStorage.setItem('todo-plus', JSON.stringify(doc));
    },
    { events, today: TODAY },
  );
  await page.reload();
}

/** スマホなら、画面を切り替える。PC では、どちらもいつも見えている */
export async function showView(page: Page, name: 'やりたいこと' | '今日やること') {
  // 「今日やること」には、件数が付く
  if (isPhone(page))
    await page
      .getByRole('navigation')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
}

/** 時間割の中の予定 */
export const blocks = (page: Page) =>
  page.getByRole('list', { name: '時間割' }).getByRole('listitem');

/** 時計の帯、ホームバー、横向きの切り欠きの幅 */
export interface Insets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

/** 画面の端が隠れる端末に見せかける */
export async function setInsets(
  page: Page,
  { top = 0, right = 0, bottom = 0, left = 0 }: Insets = {},
) {
  const chrome = await page.context().newCDPSession(page);
  await chrome.send('Emulation.setSafeAreaInsetsOverride', {
    insets: {
      top,
      topMax: top,
      right,
      rightMax: right,
      bottom,
      bottomMax: bottom,
      left,
      leftMax: left,
    },
  });
}

/** 横向きの iPhone。小さいほうは1画面ずつ、大きいほうは2列になる */
export const LANDSCAPE = [
  { width: 844, height: 390, insets: { left: 59, right: 59, bottom: 21 } },
  { width: 932, height: 430, insets: { left: 59, right: 59, bottom: 21 } },
];
