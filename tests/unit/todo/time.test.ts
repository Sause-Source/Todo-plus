import { describe, expect, test } from 'vitest';
import { formatClock, formatMinutes, minutesError, stepMinutes } from '../../../src/todo/time';

describe('R1: 時間の表し方', () => {
  test.each([
    [30, '30分'],
    [60, '1時間'],
    [75, '1時間15分'],
    [150, '2時間30分'],
    [1440, '24時間'],
    [0, '0分'],
  ])('%i分は「%s」と出す', (minutes, text) => {
    expect(formatMinutes(minutes)).toBe(text);
  });
});

test.each([
  [0, '0:00'],
  [545, '9:05'],
  [1439, '23:59'],
])('時刻の%i分は「%s」と出す', (time, text) => {
  expect(formatClock(time)).toBe(text);
});

describe('R1: 時間の増減の刻み', () => {
  test('30分から増やすと、45分、1時間、1時間15分、…、2時間、2時間30分と進む', () => {
    const seen: number[] = [];
    let now = 30;
    for (let i = 0; i < 8; i++) {
      now = stepMinutes(now, 1);
      seen.push(now);
    }
    expect(seen).toEqual([45, 60, 75, 90, 105, 120, 150, 180]);
  });

  test('30分から減らすと5分まで下がり、そこで止まる', () => {
    const seen: number[] = [];
    let now = 30;
    for (let i = 0; i < 6; i++) {
      now = stepMinutes(now, -1);
      seen.push(now);
    }
    expect(seen).toEqual([25, 20, 15, 10, 5, 5]);
  });

  test('刻みにない値からは、すぐ隣の刻みに移る', () => {
    expect(stepMinutes(40, 1)).toBe(45);
    expect(stepMinutes(40, -1)).toBe(30);
    expect(stepMinutes(3, -1)).toBe(5);
  });

  test('24時間より先には進まない', () => {
    expect(stepMinutes(1410, 1)).toBe(1440);
    expect(stepMinutes(1440, 1)).toBe(1440);
    expect(stepMinutes(3000, -1)).toBe(1440);
  });
});

describe('R1: 使えない時間には理由を返す', () => {
  test.each([
    [null, '「45」「1時間15分」のように入れてください'],
    [0, '時間は1分以上にしてください'],
    [-5, '時間は1分以上にしてください'],
    [1441, '時間は24時間以内にしてください'],
    [1, null],
    [1440, null],
  ])('%s', (minutes, message) => {
    expect(minutesError(minutes)).toBe(message);
  });
});
