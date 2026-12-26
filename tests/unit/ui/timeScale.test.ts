import { describe, expect, test } from 'vitest';
import { createTimeScale } from '../../../src/ui/timeScale';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const box = (start: number, end: number, minHeight: number) => ({ start, end, minHeight });

describe('時間割の縦の軸', () => {
  test('1分を1.1pxとする', () => {
    const scale = createTimeScale(at(8), at(22), []);
    expect(scale.height).toBeCloseTo(14 * 66);
    expect(scale.y(at(9))).toBeCloseTo(66);
    expect(scale.time(66)).toBeCloseTo(at(9));
  });

  test('短い項目の時間だけを、入る高さまで伸ばす', () => {
    const scale = createTimeScale(at(8), at(10), [box(at(9), at(9, 10), 48)]);
    expect(scale.y(at(9))).toBeCloseTo(66);
    expect(scale.y(at(9, 10)) - scale.y(at(9))).toBeCloseTo(48);
    expect(scale.height).toBeCloseTo(66 + 48 + 55);
  });

  test('長い項目は、伸ばさない', () => {
    expect(createTimeScale(at(8), at(10), [box(at(8), at(10), 48)]).height).toBeCloseTo(132);
  });

  test('重なった項目は、どれも下限の高さになる', () => {
    const boxes = [
      box(at(9), at(9, 30), 142),
      box(at(9, 20), at(9, 40), 142),
      box(at(9), at(11), 60),
    ];
    const scale = createTimeScale(at(8), at(12), boxes);
    for (const { start, end, minHeight } of boxes) {
      expect(scale.y(end) - scale.y(start)).toBeGreaterThanOrEqual(minHeight - 0.01);
    }
  });

  test('高さと時刻は、どの時刻でも行き来でき、時刻が進むと必ず下になる', () => {
    const scale = createTimeScale(0, at(24), [
      box(at(9), at(9, 1), 48),
      box(at(23, 58), at(23, 59), 48),
    ]);
    let last = -1;
    for (let time = 0; time <= at(24); time += 7) {
      expect(scale.time(scale.y(time))).toBeCloseTo(time);
      expect(scale.y(time)).toBeGreaterThan(last);
      last = scale.y(time);
    }
  });
});
