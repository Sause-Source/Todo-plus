import { describe, expect, test } from 'vitest';
import { EVERY_DAY } from '../../../src/todo/days';
import {
  EMPTY_PARTS,
  type Parts,
  partsOf,
  readParts,
  setEnd,
  setStart,
  setWeekdays,
  stepTime,
  switchClock,
  switchRepeat,
  toInput,
  toggleWeekday,
  typeTime,
} from '../../../src/todo/parts';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const AFTER = 'おわりは、はじまりより後の時刻にしてください';
const LIMIT = 'おわりは23:59までにしてください';
const NINE = at(9);
const event = switchClock(EMPTY_PARTS, NINE);
const span = (parts: Parts) => {
  const { start, end, minutes, endError } = readParts(parts);
  return { start, end, minutes, endError };
};

describe('R3: 時刻を決める', () => {
  test('初めは切。入れると、勧める時刻から仮の30分になる', () => {
    expect(readParts(EMPTY_PARTS)).toMatchObject({ start: null, end: null, repeat: null });
    expect(readParts(event)).toMatchObject({ start: NINE, end: at(9, 30), estimated: true });
  });

  test('はじまりを変えると長さを保ち、おわりを変えると長さが変わる', () => {
    const long = setEnd(event, at(10));
    expect(readParts(long)).toMatchObject({ minutes: 60, estimated: false });
    expect(span(setStart(long, at(13)))).toEqual({
      start: at(13),
      end: at(14),
      minutes: 60,
      endError: null,
    });
    expect(readParts(setStart(event, at(13))).estimated).toBe(true);
  });

  test('時間を変えると、おわりが動く', () => {
    expect(span(stepTime(event, 1))).toMatchObject({ start: NINE, end: at(9, 45) });
    expect(span(typeTime(event, '90'))).toMatchObject({ end: at(10, 30) });
  });

  test.each([at(9), at(8), 0])(
    'おわりがはじまり以前（%i分）なら理由を返し、長さは変えない',
    (end) => {
      expect(span(setEnd(event, end))).toEqual({ start: NINE, end, minutes: 30, endError: AFTER });
    },
  );

  test('使えないおわりは、はじまりか時間を直すと使えるようになる', () => {
    const wrong = setEnd(event, at(8));
    expect(span(setStart(wrong, at(7)))).toEqual({
      start: at(7),
      end: at(8),
      minutes: 60,
      endError: null,
    });
    expect(span(stepTime(wrong, 1))).toMatchObject({ end: at(9, 45), endError: null });
    expect(span(typeTime(wrong, '60'))).toMatchObject({ end: at(10), endError: null });
    expect(span(setEnd(wrong, at(11)))).toMatchObject({ minutes: 120, endError: null });
  });

  test('おわりは23:59まで', () => {
    expect(span(setEnd(event, at(23, 59))).endError).toBeNull();
    expect(span(setStart(event, at(23, 29))).endError).toBeNull();
    expect(span(setStart(event, at(23, 30)))).toMatchObject({ end: null, endError: LIMIT });
  });

  test('切ると値を出さず、入れ直すと、前の時刻と曜日に戻る', () => {
    const custom = toggleWeekday(switchRepeat(setStart(event, at(13))), 6);
    const off = switchClock(custom, at(20));
    // 曜日は、時刻を切っても残る。くり返すやりたいことになる
    expect(readParts(off)).toMatchObject({
      start: null,
      end: null,
      repeat: [0, 1, 2, 3, 4, 5],
      endError: null,
    });
    expect(readParts(switchClock(off, at(20)))).toMatchObject({
      start: at(13),
      repeat: [0, 1, 2, 3, 4, 5],
    });
  });
});

describe('R3: くり返す曜日', () => {
  const days = (parts: Parts) => readParts(parts).repeat;

  test('入れると毎日。曜日は、押すたびに入り切りし、月曜から順に並ぶ', () => {
    const daily = switchRepeat(event);
    expect(days(event)).toBeNull();
    expect(days(daily)).toEqual(EVERY_DAY);
    const none = setWeekdays(daily, []);
    expect(days(none)).toEqual([]);
    expect(days([5, 0, 2].reduce(toggleWeekday, none))).toEqual([0, 2, 5]);
    expect(days(toggleWeekday(daily, 0))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test('切って入れ直すと、前の曜日に戻る。1つも選んでいなければ毎日になる', () => {
    const some = setWeekdays(switchRepeat(event), [1, 3]);
    expect(days(switchRepeat(some))).toBeNull();
    expect(days(switchRepeat(switchRepeat(some)))).toEqual([1, 3]);
    expect(days(switchRepeat(switchRepeat(setWeekdays(some, []))))).toEqual(EVERY_DAY);
  });
});

describe('R3: 項目との行き来', () => {
  test('予定を部品に入れて、そのまま戻すと、同じ内容になる', () => {
    const content = { name: '授業', minutes: 90, estimated: false, start: at(10), repeat: [0, 2] };
    expect(toInput('授業', readParts(partsOf(content)))).toEqual(content);
    const wish = { name: '洗濯', minutes: 30, estimated: true };
    expect(toInput('洗濯', readParts(partsOf(wish)))).toEqual(wish);
  });

  test.each([[[2, 5]], [[]]])('R2: くり返すやりたいことも同じ。曜日は%j', (repeat) => {
    const wish = { name: '洗濯', minutes: 40, estimated: false, repeat };
    expect(toInput('洗濯', readParts(partsOf(wish)))).toEqual(wish);
  });

  test('曜日を1つも選ばなければ、くり返さない予定になる', () => {
    const none = setWeekdays(switchRepeat(event), []);
    expect(toInput('授業', readParts(none))).not.toHaveProperty('repeat');
  });
});
