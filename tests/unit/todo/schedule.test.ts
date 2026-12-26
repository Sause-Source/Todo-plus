import { describe, expect, test } from 'vitest';
import {
  arrangeColumns,
  firstFit,
  freeSpans,
  longestFit,
  takeOut,
} from '../../../src/todo/schedule';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const span = (start: number, end: number) => ({ start, end });
/** `app.md` の「配置の決まり」の例の予定 */
const EVENTS = [span(at(10), at(11)), span(at(12), at(13)), span(at(15), at(15, 30))];
const DAY = span(at(8), at(22));

describe('R6: 空き', () => {
  test('いまから使える時間の終わりまでの、予定のない時間', () => {
    expect(freeSpans(DAY, at(9, 10), EVENTS)).toEqual([
      span(at(9, 10), at(10)),
      span(at(11), at(12)),
      span(at(13), at(15)),
      span(at(15, 30), at(22)),
    ]);
  });

  test('使える時間の前なら、使える時間の始まりから', () => {
    expect(freeSpans(DAY, at(6), [])).toEqual([DAY]);
  });

  test('重なった予定と、使える時間からはみ出た予定を、二重に数えない', () => {
    const busy = [
      span(at(9), at(12)),
      span(at(10), at(11)),
      span(at(7), at(8, 30)),
      span(at(21), at(23)),
    ];
    expect(freeSpans(DAY, 0, busy)).toEqual([span(at(8, 30), at(9)), span(at(12), at(21))]);
  });

  test('使える時間の後の予定があっても、空きは使える時間の終わりまで', () => {
    expect(freeSpans(DAY, at(20), [span(at(23), at(23, 30))])).toEqual([span(at(20), at(22))]);
  });

  test('予定の途中なら、その予定の終わりから。使える時間が終わったら空きはない', () => {
    expect(freeSpans(DAY, at(10, 30), EVENTS)[0]).toEqual(span(at(11), at(12)));
    expect(freeSpans(DAY, at(22), EVENTS)).toEqual([]);
    expect(freeSpans(DAY, at(23), EVENTS)).toEqual([]);
  });
});

describe('R4: 続けて空いている、最も早い時間', () => {
  test('`app.md` の「配置の決まり」の例のとおりに入る', () => {
    const busy = [...EVENTS];
    const place = (minutes: number) => {
      const start = firstFit(minutes, DAY, at(9, 10), busy);
      if (start !== null) busy.push(span(start, start + minutes));
      return start;
    };
    expect([15, 40, 45, 120, 20].map(place)).toEqual([
      at(9, 10),
      at(11),
      at(13),
      at(15, 30),
      at(9, 25),
    ]);
  });

  test('いまを5分に切り上げた時刻より前には入らない', () => {
    expect(firstFit(30, DAY, at(9, 11), [])).toBe(at(9, 15));
    expect(firstFit(30, DAY, at(9, 15), [])).toBe(at(9, 15));
    expect(firstFit(30, DAY, at(6), [])).toBe(at(8));
  });

  test('5分刻みでない予定の後も、5分刻みの時刻に入る', () => {
    expect(firstFit(30, DAY, at(9), [span(at(9), at(10, 7))])).toBe(at(10, 10));
  });

  test('5分に切り上げると予定にかかるなら、次の空きに入る', () => {
    expect(firstFit(28, DAY, at(9, 31), EVENTS)).toBe(at(11));
  });

  test('ちょうどの長さなら入り、1分でも足りなければ次の空きか、なし', () => {
    expect(firstFit(60, DAY, at(9, 10), EVENTS)).toBe(at(11));
    expect(firstFit(61, DAY, at(9, 10), EVENTS)).toBe(at(13));
    expect(firstFit(390, DAY, at(9, 10), EVENTS)).toBe(at(15, 30));
    expect(firstFit(391, DAY, at(9, 10), EVENTS)).toBeNull();
    expect(firstFit(30, DAY, at(21, 40), [])).toBeNull();
  });
});

describe('R4: 空きに入る、最も長い時間', () => {
  test('5分刻みの時刻から数える。空きがなければ0', () => {
    expect(longestFit(freeSpans(DAY, at(9, 10), EVENTS))).toBe(390);
    expect(longestFit([span(at(21, 41), at(22))])).toBe(15);
    expect(longestFit([span(at(21, 58), at(22))])).toBe(0);
    expect(longestFit([])).toBe(0);
  });

  test('置いた時間を、空きから除く', () => {
    const free = [span(at(9), at(10)), span(at(11), at(12))];
    expect(takeOut(free, span(at(11, 5), at(11, 20)))).toEqual([
      span(at(9), at(10)),
      span(at(11), at(11, 5)),
      span(at(11, 20), at(12)),
    ]);
    expect(takeOut(free, span(at(9), at(10)))).toEqual([span(at(11), at(12))]);
  });
});

describe('R5: 重なったものの並べ方。置いた順に渡す', () => {
  test('重ならなければ、横に並べない', () => {
    expect(arrangeColumns([span(at(10), at(11)), span(at(11), at(12))])).toEqual([
      { column: 0, columns: 1 },
      { column: 0, columns: 1 },
    ]);
  });

  test('後から置いたほうが右。後のほうが早く始まっても同じ', () => {
    expect(arrangeColumns([span(at(12), at(13)), span(at(11, 30), at(12, 15))])).toEqual([
      { column: 0, columns: 2 },
      { column: 1, columns: 2 },
    ]);
  });

  test('3つが重なるとき、`app.md` の例のとおり、昼食、部屋の片づけ、洗濯の順になる', () => {
    const lunch = span(at(12), at(13));
    const room = span(at(11, 30), at(12, 15));
    const laundry = span(at(11, 25), at(12, 5));
    expect(arrangeColumns([lunch, room, laundry]).map((c) => c.column)).toEqual([0, 1, 2]);
    // 部屋の片づけを動かし直すと、一番右になる
    expect(arrangeColumns([lunch, laundry, room]).map((c) => c.column)).toEqual([0, 1, 2]);
  });

  test('つながって重なるものは1組にし、重なる相手がなければ左端に置く', () => {
    const [a, b, c] = arrangeColumns([
      span(at(10), at(11)),
      span(at(10, 30), at(12)),
      span(at(11, 30), at(13)),
    ]);
    expect([a, b, c]).toEqual([
      { column: 0, columns: 3 },
      { column: 1, columns: 3 },
      { column: 2, columns: 3 },
    ]);
    // 10時と11時半は直接は重ならないので、どちらも左端
    expect(
      arrangeColumns([span(at(10), at(11)), span(at(11, 30), at(13)), span(at(10, 30), at(12))]),
    ).toEqual([
      { column: 0, columns: 2 },
      { column: 0, columns: 2 },
      { column: 1, columns: 2 },
    ]);
  });

  test('長い予定の後半だけに重なるものも、同じ組の幅になる', () => {
    const spans = [
      span(at(10), at(14)),
      span(at(10, 30), at(11, 30)),
      span(at(10, 45), at(11)),
      span(at(12), at(13)),
    ];
    expect(arrangeColumns(spans)).toEqual([
      { column: 0, columns: 3 },
      { column: 1, columns: 3 },
      { column: 2, columns: 3 },
      { column: 1, columns: 3 },
    ]);
  });

  test('別の組の幅は変えない', () => {
    const [, , alone] = arrangeColumns([
      span(at(10), at(11)),
      span(at(10), at(11)),
      span(at(14), at(15)),
    ]);
    expect(alone).toEqual({ column: 0, columns: 1 });
  });
});
