import { expect, test } from 'vitest';
import { choose, type Doc, type Item, setStart } from '../../../src/todo/items';
import { arrange, makePlan } from '../../../src/todo/plan';
import {
  at,
  moveAllToFree,
  nextStamp,
  WEDNESDAY,
  withExampleEvents,
  write,
} from '../../helpers/plans';

// 速さを測るので、ほかのテストがすべて終わってから、単独で動かす（vite.config.ts）

const NOW = at(9, 10);
const plan = (doc: Doc) => makePlan(doc, WEDNESDAY, NOW);
const isPlain = (item: Item) => item.content.start === undefined;

test('200件を選んでいても、判定まですぐに終わる', () => {
  let doc = withExampleEvents();
  for (let i = 0; i < 200; i++) doc = write(doc, `項目${i}`, 5 + (i % 7) * 5);
  for (const item of [...doc.items]) {
    if (item.content.start === undefined) doc = choose(doc, item, WEDNESDAY, nextStamp());
  }
  const before = performance.now();
  doc = arrange(doc, WEDNESDAY, NOW, nextStamp());
  expect(plan(doc).verdict.kind).toBe('unfit');
  expect(performance.now() - before).toBeLessThan(100);
});

test('200件を選んでいて、多くが重なっていても、判定と「空きに移す」がすぐに終わる', () => {
  let doc = withExampleEvents();
  for (let i = 0; i < 200; i++) doc = write(doc, `項目${i}`, 5 + (i % 7) * 5);
  for (const item of [...doc.items].filter(isPlain)) {
    doc = choose(doc, item, WEDNESDAY, nextStamp());
    doc = setStart(doc, item, WEDNESDAY, at(21, 55), nextStamp());
  }
  // PC がたまたま忙しかった分を除くため、一番速い回で比べる
  const took = [1, 2, 3].map(() => {
    const before = performance.now();
    const arranged = arrange(doc, WEDNESDAY, NOW, nextStamp());
    plan(arranged);
    moveAllToFree(arranged, NOW);
    return performance.now() - before;
  });
  expect(Math.min(...took)).toBeLessThan(500);
});
