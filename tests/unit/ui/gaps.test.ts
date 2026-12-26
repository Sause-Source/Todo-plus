import { expect, test } from 'vitest';
import { gapLabels } from '../../../src/ui/gaps';
import { createTimeScale } from '../../../src/ui/timeScale';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const span = (start: number, end: number) => ({ start, end });
const labels = (free: [number, number][], blocks: [number, number, number?][]) => {
  const boxes = blocks.map(([start, end, minHeight = 0]) => ({ ...span(start, end), minHeight }));
  const scale = createTimeScale(at(8), at(22), boxes);
  return gapLabels(
    free.map((gap) => span(...gap)),
    boxes,
    scale,
  ).map(({ text, top, height }) => ({
    text,
    from: Math.round(scale.time(top)),
    to: Math.round(scale.time(top + height)),
  }));
};

test('15分以上の空きに、長さを書く。短いものと、低いものは省く', () => {
  expect(
    labels(
      [
        [at(9), at(9, 14)],
        [at(10), at(10, 20)],
        [at(11), at(11, 30)],
      ],
      [],
    ),
  ).toEqual([{ text: '空き 30分', from: at(11), to: at(11, 30) }]);
});

test('空きの中に完了したものがあれば、項目のない所のうち、一番広い所に、いつからの空きかを書く', () => {
  expect(labels([[at(11), at(13)]], [[at(11), at(11, 40)]])).toEqual([
    { text: '空き 11:00から2時間', from: at(11, 40), to: at(13) },
  ]);
  // 同じ広さなら、早いほう
  expect(labels([[at(11), at(13)]], [[at(11, 50), at(12, 10)]])).toEqual([
    { text: '空き 11:00から2時間', from: at(11), to: at(11, 50) },
  ]);
});

test('空きが項目で埋まっているか、残りが低ければ省く', () => {
  expect(labels([[at(11), at(12)]], [[at(11), at(12)]])).toEqual([]);
  expect(labels([[at(11), at(12)]], [[at(11), at(11, 45)]])).toEqual([]);
  // 横に並んで一部だけ空いている所は、空いていないとみなす
  expect(
    labels(
      [[at(11), at(12)]],
      [
        [at(11), at(11, 30)],
        [at(11, 20), at(12)],
      ],
    ),
  ).toEqual([]);
});
