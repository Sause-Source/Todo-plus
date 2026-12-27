const DAY_MS = 24 * 60 * 60 * 1000;
/** 曜日の名前。月曜から順 */
export const WEEKDAYS = '月火水木金土日';

/** 曜日は、月曜が0、日曜が6 */
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const weekdayName = (weekday: number) => WEEKDAYS.charAt(weekday);

/** 端末の暦での日付を、1日に1つ増える番号にする */
export function dayOf(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** 番号0の日（1970年1月1日）は木曜 */
export const weekdayOf = (day: number) => (day + 3) % 7;

/** 12月25日 */
export function formatDate(day: number): string {
  const date = new Date(day * DAY_MS);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

/** 12月25日（金） */
export const formatDay = (day: number) => `${formatDate(day)}（${weekdayName(weekdayOf(day))}）`;

/** くり返す曜日の書き方。曜日は小さい順に渡す */
export function repeatLabel(weekdays: number[]): string {
  const names = weekdays.map(weekdayName);
  if (names.length === 7) return '毎日';
  if (names.join('') === '月火水木金') return '平日';
  if (names.length > 1) return names.join('・');
  return names.length ? `毎週${names[0]}曜` : '終わっても残す';
}
