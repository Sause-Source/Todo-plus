import { describe, expect, test } from 'vitest';
import {
  EVERY_DAY,
  dayOf,
  formatDate,
  formatDay,
  repeatLabel,
  weekdayOf,
} from '../../../src/todo/days';

const day = (year: number, month: number, date: number) => dayOf(new Date(year, month - 1, date));

describe('日付', () => {
  test('同じ日なら時刻によらず同じ番号になり、次の日は1つ増える', () => {
    const morning = dayOf(new Date(2026, 5, 10, 0, 0, 0));
    expect(dayOf(new Date(2026, 5, 10, 23, 59, 59))).toBe(morning);
    expect(dayOf(new Date(2026, 5, 11, 0, 0, 0))).toBe(morning + 1);
    expect(day(2027, 1, 1) - day(2026, 12, 31)).toBe(1);
  });

  test('曜日は、月曜が0、日曜が6', () => {
    expect(weekdayOf(day(2026, 6, 8))).toBe(0);
    expect(weekdayOf(day(2026, 6, 10))).toBe(2);
    expect(weekdayOf(day(2026, 6, 14))).toBe(6);
  });

  test('日付の書き方', () => {
    expect(formatDay(day(2026, 6, 10))).toBe('6月10日（水）');
    expect(formatDate(day(2026, 12, 25))).toBe('12月25日');
  });
});

describe('R3: くり返しの書き方', () => {
  test.each([
    [EVERY_DAY, '毎日'],
    [[0, 1, 2, 3, 4], '平日'],
    [[2, 5], '水・土'],
    [[5], '毎週土曜'],
    [[], '終わっても残す'],
  ])('%j は「%s」', (days, label) => {
    expect(repeatLabel(days)).toBe(label);
  });
});
