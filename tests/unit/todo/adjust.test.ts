import { describe, expect, test } from 'vitest';
import {
  type Doc,
  EMPTY_DOC,
  isLockedOn,
  type Item,
  mergeDocs,
  parseDoc,
  restoreLock,
  restoreToday,
  sameDoc,
  setDayWindow,
  setDone,
  setLock,
  setStart,
  unchoose,
  writeContent,
  clearStart,
  choose,
  deleteItem,
  skipToday,
  bringBack,
} from '../../../src/todo/items';
import {
  arrange,
  complete,
  makePlan,
  moveToFree,
  placeAgain,
  type Plan,
  restoreSlots,
  settle,
} from '../../../src/todo/plan';
import { arrangeColumns, nearestStart, overlaps } from '../../../src/todo/schedule';
import {
  at,
  chooseAll,
  chooseNamed,
  completeNamed,
  createRandom,
  itemNamed,
  lock,
  moveAllToFree,
  moveNamed,
  nextStamp,
  operate,
  startsOf,
  WEDNESDAY,
  withExampleEvents,
  write,
  writeEvent,
} from '../../helpers/plans';

const NOW = at(9, 10);
const EXAMPLE = { A: 15, B: 40, C: 45, D: 120, E: 20 };
const example = () => chooseAll(withExampleEvents(), EXAMPLE, NOW);
const drop = (doc: Doc, name: string, now = NOW) =>
  operate(doc, now, (d) => unchoose(d, [itemNamed(d, name)], nextStamp()));
const resize = (doc: Doc, name: string, minutes: number, now = NOW) =>
  operate(doc, now, (d) => {
    const item = itemNamed(d, name);
    return writeContent(d, item, { ...item.content, minutes }, nextStamp());
  });
const reopen = (doc: Doc, name: string, now = NOW) =>
  operate(doc, now, (d) => setDone(d, itemNamed(d, name), undefined, nextStamp()));
const usable = (doc: Doc, start: number, end: number, now = NOW) =>
  operate(doc, now, (d) => setDayWindow(d, start, end, nextStamp()));
const plan = (doc: Doc, now = NOW, day = WEDNESDAY) => makePlan(doc, day, now);
const verdict = (doc: Doc, now = NOW) => plan(doc, now).verdict;
const total = ({ free }: Plan) => free.reduce((sum, { start, end }) => sum + end - start, 0);
const stateOf = (doc: Doc, name: string, now = NOW) =>
  plan(doc, now).tasks.find(({ item }) => item.content.name === name)?.state;
/** 時間割の、左からの並び */
const columnsOf = (doc: Doc, now = NOW) => {
  const { blocks } = plan(doc, now);
  return Object.fromEntries(
    arrangeColumns(blocks).map(({ column }, i) => [blocks[i]?.item.content.name, column]),
  );
};

describe('R5・R14: 「配置の決まり」の例', () => {
  test('確定してから A を外しても動かず、続けて選んだものは残りの空きに入る', () => {
    const locked = drop(lock(example(), NOW), 'A');
    expect(startsOf(locked, NOW)).toEqual({
      B: at(11),
      C: at(13),
      D: at(15, 30),
      E: at(9, 25),
    });
    const more = chooseAll(locked, { F: 15, G: 300 }, NOW);
    expect(startsOf(more, NOW)).toEqual({
      B: at(11),
      C: at(13),
      D: at(15, 30),
      E: at(9, 25),
      F: at(9, 10),
      G: null,
    });
  });

  test('C を11:40に動かすと、D が空いた所に入り、昼の予定と重なる。「空きに移す」で戻る', () => {
    const moved = moveNamed(example(), 'C', at(11, 40), NOW);
    expect(startsOf(moved, NOW)).toMatchObject({ C: at(11, 40), D: at(13) });
    expect(stateOf(moved, 'C')).toBe('overlap');
    expect(verdict(moved)).toMatchObject({
      kind: 'overlap',
      detail: '「C」と「昼食」',
      action: 'move',
    });
    const back = moveAllToFree(moved, NOW);
    expect(startsOf(back, NOW)).toEqual(startsOf(example(), NOW));
    expect(plan(back).tasks.some(({ isManual }) => isManual)).toBe(false);
    expect(verdict(back).kind).toBe('fits');
  });
});

describe('R5: 手で決めた時刻', () => {
  test('ほかのものを選ぶ、外す、時間を変えるでも動かず、ほかのものが避ける', () => {
    let doc = moveNamed(example(), 'B', at(17), NOW);
    expect(stateOf(doc, 'B')).toBe('manual');
    doc = chooseAll(doc, { F: 30 }, NOW);
    doc = resize(drop(doc, 'A'), 'D', 200);
    expect(startsOf(doc, NOW)).toEqual({
      B: at(17),
      C: at(9, 10),
      D: at(17, 40),
      E: at(11),
      F: at(11, 20),
    });
    expect(verdict(doc).kind).toBe('fits');
    expect(startsOf(doc, at(20)).B).toBe(at(17));
  });

  test('「自動に戻す」で、自動の並びに戻る。いまより前に動かしてあっても戻る', () => {
    for (const start of [at(17), at(8, 5)]) {
      const moved = moveNamed(example(), 'B', start, NOW);
      const back = operate(moved, NOW, (d) => clearStart(d, itemNamed(d, 'B'), nextStamp()));
      expect(startsOf(back, NOW)).toEqual(startsOf(example(), NOW));
      expect(stateOf(back, 'B')).toBeNull();
    }
  });

  test('外して選び直すと、手で決めた印は消える', () => {
    const doc = drop(moveNamed(example(), 'B', at(17), NOW), 'B');
    expect(startsOf(chooseNamed(doc, 'B', NOW), NOW).B).not.toBe(at(17));
  });

  test('時刻は5分刻みで、使える時間の中に収まる。入らない長さなら動かせない', () => {
    const day = { start: at(8), end: at(22) };
    expect(nearestStart(at(14, 3), 40, day)).toBe(at(14, 5));
    expect(nearestStart(at(3), 40, day)).toBe(at(8));
    expect(nearestStart(at(23), 40, day)).toBe(at(21, 20));
    expect(nearestStart(at(23), 7, { start: at(8, 3), end: at(22) })).toBe(at(21, 50));
    expect(nearestStart(at(3), 7, { start: at(8, 3), end: at(22) })).toBe(at(8, 5));
    expect(nearestStart(at(9), 15 * 60, day)).toBeNull();
  });

  test('日付が変わっても、まだ過ぎていない時刻はそのまま。過ぎていれば並び直し、その後は動かない', () => {
    const next = WEDNESDAY + 1;
    const doc = moveNamed(chooseAll(EMPTY_DOC, { A: 30, B: 30 }, NOW), 'B', at(17), NOW);
    const early = settle(doc, next, at(9), nextStamp());
    expect(startsOf(early, at(9), next)).toEqual({ A: at(9), B: at(17) });
    expect(startsOf(early, at(18), next).B).toBe(at(17));
    expect(settle(early, next, at(18), nextStamp())).toBe(early);
    const late = settle(doc, next, at(18), nextStamp());
    expect(startsOf(late, at(18), next)).toEqual({ A: at(18), B: at(18, 30) });
    expect(settle(late, next, at(20), nextStamp())).toBe(late);
  });
});

describe('R5: 手で決めた時刻と、3日以上', () => {
  const [THURSDAY, FRIDAY] = [WEDNESDAY + 1, WEDNESDAY + 2];
  const open = (doc: Doc, day: number, now: number) => settle(doc, day, now, nextStamp());
  const taskOn = (doc: Doc, name: string, day: number, now: number) =>
    plan(doc, now, day).tasks.find(({ item }) => item.content.name === name);
  /** 水曜の8:00に洗濯（40分）を選び、10:00と決める */
  const washing = (start = at(10)) =>
    moveNamed(chooseAll(EMPTY_DOC, { 洗濯: 40 }, at(8)), '洗濯', start, at(8));

  test('過ぎて使わなくなった時刻は、さらに次の日にも使わない', () => {
    const second = open(washing(), THURSDAY, at(15));
    expect(taskOn(second, '洗濯', THURSDAY, at(15))).toMatchObject({ start: at(15), state: null });
    for (const day of [FRIDAY, FRIDAY + 1, FRIDAY + 7]) {
      const later = open(second, day, at(8));
      expect(taskOn(later, '洗濯', day, at(8))).toMatchObject({ start: at(8), state: null });
      const again = operate(later, at(8), (d) => placeAgain(d, day, at(8), nextStamp()), day);
      expect(taskOn(again, '洗濯', day, at(8))).toMatchObject({ start: at(8), state: null });
    }
  });

  test('まだ過ぎていなければ、使い続ける。過ぎた日の後は使わない', () => {
    const second = open(washing(), THURSDAY, at(9));
    const third = open(second, FRIDAY, at(9));
    for (const [doc, day] of [
      [second, THURSDAY],
      [third, FRIDAY],
    ] as const)
      expect(taskOn(doc, '洗濯', day, at(9))).toMatchObject({ start: at(10), state: 'manual' });
    const fourth = open(third, FRIDAY + 1, at(12));
    const fifth = open(fourth, FRIDAY + 2, at(8));
    expect(taskOn(fifth, '洗濯', FRIDAY + 2, at(8))).toMatchObject({ start: at(8), state: null });
  });

  test('自動で置いた時刻が、前に決めた時刻と同じでも、手で決めたものにしない', () => {
    const second = open(washing(at(8)), THURSDAY, at(15));
    const third = open(second, FRIDAY, at(7));
    expect(taskOn(third, '洗濯', FRIDAY, at(7))).toMatchObject({ start: at(8), state: null });
    const withEvent = operate(
      third,
      at(7),
      (d) => writeEvent(d, '会議', at(8), at(9), FRIDAY),
      FRIDAY,
    );
    expect(taskOn(withEvent, '洗濯', FRIDAY, at(7))).toMatchObject({ start: at(9), state: null });
  });

  test('使わなくなった後に決め直した時刻は、また使う。元に戻すと、使わないままに戻る', () => {
    const second = open(washing(), THURSDAY, at(15));
    const item = itemNamed(second, '洗濯');
    const moved = operate(
      second,
      at(15),
      (d) => setStart(d, item, THURSDAY, at(17), nextStamp()),
      THURSDAY,
    );
    const third = open(moved, FRIDAY, at(8));
    expect(taskOn(third, '洗濯', FRIDAY, at(8))).toMatchObject({ start: at(17), state: 'manual' });
    const back = operate(moved, at(15), (d) => restoreToday(d, item, nextStamp()), THURSDAY);
    for (const [doc, day, now] of [
      [back, THURSDAY, at(15)],
      [open(back, FRIDAY, at(8)), FRIDAY, at(8)],
    ] as const)
      expect(taskOn(doc, '洗濯', day, now)).toMatchObject({ start: now, state: null });
  });

  test('まだ前の日のタブや端末が後から操作しても、使わなくなった時刻はよみがえらない', () => {
    const first = write(washing(), '読書', 30);
    const second = open(first, THURSDAY, at(15));
    // 新しい日の内容を知らないまま操作した場合と、取り込んでから操作した場合
    for (const seen of [first, mergeDocs(first, second)]) {
      const old = operate(seen, at(23, 59), (d) =>
        choose(d, itemNamed(d, '読書'), WEDNESDAY, nextStamp()),
      );
      for (const merged of [mergeDocs(second, old), mergeDocs(old, second)]) {
        expect(taskOn(merged, '洗濯', THURSDAY, at(15))?.start).toBe(at(15));
        const third = open(open(merged, THURSDAY, at(15)), FRIDAY, at(8));
        expect(taskOn(third, '洗濯', FRIDAY, at(8))).toMatchObject({ start: at(8), state: null });
        expect(taskOn(third, '読書', FRIDAY, at(8))?.start).toBe(at(8, 40));
      }
    }
  });

  test('新しい日に使っている時刻は、過ぎた後に前の日のタブや端末が操作しても、動かない', () => {
    const first = write(chooseAll(washing(), { 掃除: 20 }, at(8)), '読書', 30);
    const second = open(first, THURSDAY, at(8));
    const now = at(10, 50);
    /** 前の日の画面での操作 */
    const operated = (seen: Doc) => {
      const old = chooseNamed(seen, '読書', at(23, 59));
      return [old, lock(old, at(23, 59))];
    };
    for (const doc of [
      ...operated(first).flatMap((old) => [mergeDocs(second, old), mergeDocs(old, second)]),
      // 新しい日の内容を取り込んでから操作し、新しい日の画面はもう閉じている
      ...operated(mergeDocs(first, second)),
    ])
      expect(startsOf(open(doc, THURSDAY, now), now, THURSDAY)).toEqual({
        掃除: at(8),
        洗濯: at(10),
        読書: now,
      });
  });

  test('端末の日付が前の日に戻っても、操作すれば置き直せる', () => {
    const doc = open(chooseAll(EMPTY_DOC, { A: 30, B: 30 }, at(8)), THURSDAY, at(9));
    expect(startsOf(drop(doc, 'A', at(8)), at(8))).toEqual({ B: at(8) });
  });

  test('日付が変わっただけの置き直しは、今日の分を書き換えない。別の端末の変更が残る', () => {
    const first = chooseAll(washing(), { 掃除: 20 }, at(8));
    const second = open(first, THURSDAY, at(15));
    for (const item of second.items) expect(item.today).toBe(itemNamed(first, item.id).today);
    const [done, dropped] = [
      completeNamed(first, '洗濯', at(20)),
      operate(first, at(20), (d) => unchoose(d, [itemNamed(d, '洗濯')], nextStamp())),
    ];
    for (const other of [done, dropped])
      for (const merged of [mergeDocs(second, other), mergeDocs(other, second)])
        expect(Object.keys(startsOf(open(merged, THURSDAY, at(15)), at(15), THURSDAY))).toEqual([
          '掃除',
        ]);
  });

  test('保存して読んでも、使わなくなったままになる。壊れた値は読まない', () => {
    const text = JSON.stringify(open(washing(), THURSDAY, at(15)));
    const third = open(parseDoc(text) as Doc, FRIDAY, at(8));
    expect(taskOn(third, '洗濯', FRIDAY, at(8))?.start).toBe(at(8));
    const broken = JSON.parse(text) as { items: Item[] };
    const items = broken.items.map((item) => ({ ...item, spent: 'x' }));
    expect(parseDoc(JSON.stringify({ ...broken, items }))).toBeNull();
  });
});

describe('R5: 重なり', () => {
  const base = () =>
    chooseAll(writeEvent(EMPTY_DOC, '昼食', at(12), at(13)), { 部屋の片づけ: 45, 洗濯: 40 }, NOW);

  test('後から置いたほうが右。3つ重なっても、動かし直しても同じ', () => {
    let doc = moveNamed(base(), '部屋の片づけ', at(11, 30), NOW);
    doc = moveNamed(doc, '洗濯', at(11, 25), NOW);
    expect(columnsOf(doc)).toEqual({ 昼食: 0, 部屋の片づけ: 1, 洗濯: 2 });
    doc = moveNamed(doc, '部屋の片づけ', at(11, 35), NOW);
    expect(columnsOf(doc)).toEqual({ 昼食: 0, 洗濯: 1, 部屋の片づけ: 2 });
    expect(verdict(doc)).toMatchObject({
      kind: 'overlap',
      headline: '時間が重なっています',
      detail: '「部屋の片づけ」と「洗濯」',
    });
  });

  test('3件以上なら、2件の名前と件数を出す', () => {
    let doc = chooseAll(base(), { 掃除: 40 }, NOW);
    for (const name of ['部屋の片づけ', '洗濯', '掃除']) doc = moveNamed(doc, name, at(12), NOW);
    expect(verdict(doc).detail).toBe('「部屋の片づけ」と「洗濯」など3件');
  });

  test('相手の名前に、完了したものや、過ぎたものを出さない', () => {
    let doc = chooseAll(base(), { 掃除: 40 }, NOW);
    doc = completeNamed(moveNamed(doc, '掃除', at(12), NOW), '掃除', NOW);
    doc = moveNamed(doc, '洗濯', at(12), NOW);
    expect(verdict(doc).detail).toBe('「洗濯」と「昼食」');
    // 昼食を外せば、完了したものと同じ時刻でも、重なりではない
    const alone = operate(doc, NOW, (d) =>
      skipToday(d, itemNamed(d, '昼食'), WEDNESDAY, nextStamp()),
    );
    expect(stateOf(alone, '洗濯')).toBe('manual');
    expect(verdict(alone).kind).toBe('fits');
  });

  test('「空きに移す」は、予定と重なるものを先に、手で決めたのが古いものから移す', () => {
    // 部屋の片づけ（古い）と洗濯（新しい）が重なる。古いほうが動く
    let doc = moveNamed(base(), '部屋の片づけ', at(15), NOW);
    doc = moveNamed(doc, '洗濯', at(15, 10), NOW);
    expect(startsOf(moveAllToFree(doc, NOW), NOW)).toEqual({ 部屋の片づけ: NOW, 洗濯: at(15, 10) });
    // 洗濯が予定とも重なるなら、新しくても洗濯が動く
    doc = moveNamed(base(), '部屋の片づけ', at(11, 10), NOW);
    doc = moveNamed(doc, '洗濯', at(11, 40), NOW);
    expect(startsOf(moveAllToFree(doc, NOW), NOW)).toEqual({ 部屋の片づけ: at(11, 10), 洗濯: NOW });
  });

  test('始まっているものより、まだ始まっていないものを先に移す', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 60, B: 30 }, NOW);
    const now = at(9, 30);
    const hit = moveNamed(doc, 'B', at(9, 45), now);
    expect(startsOf(moveAllToFree(hit, now), now)).toEqual({ A: at(9, 10), B: at(10, 10) });
  });

  test('確定した後は、最後に置いたものから移し、ほかは動かさない', () => {
    let doc = moveNamed(base(), '部屋の片づけ', at(15), NOW);
    doc = lock(moveNamed(doc, '洗濯', at(15, 10), NOW), NOW);
    expect(startsOf(moveAllToFree(doc, NOW), NOW)).toEqual({ 部屋の片づけ: at(15), 洗濯: NOW });
  });

  test('移せる空きがなくても終わり、入らないものになる', () => {
    let doc = chooseAll(usable(EMPTY_DOC, at(8), at(10)), { A: 40, B: 40 }, NOW);
    doc = moveNamed(moveNamed(doc, 'A', at(9, 20), NOW), 'B', at(9, 20), NOW);
    expect(verdict(doc)).toMatchObject({ kind: 'overlap', action: 'move' });
    const after = moveAllToFree(doc, NOW);
    expect(startsOf(after, NOW)).toEqual({ A: null, B: at(9, 20) });
    expect(verdict(after).kind).toBe('unfit');
  });
});

describe('R5: 使える時間の外', () => {
  test('すべて空きに移せるなら、名前と「空きに移す」を出し、1回で直る', () => {
    let doc = moveNamed(chooseAll(EMPTY_DOC, { A: 40, B: 30 }, NOW), 'A', at(21), NOW);
    doc = usable(doc, at(8), at(20));
    expect(stateOf(doc, 'A')).toBe('outside');
    expect(verdict(doc)).toMatchObject({
      kind: 'outside',
      headline: '使える時間の外に出ています',
      detail: '「A」',
      action: 'move',
      unfit: [],
      advice: [],
    });
    expect(startsOf(moveAllToFree(doc, NOW), NOW)).toEqual({ A: NOW, B: at(9, 50) });
  });

  test('3件以上は、2件の名前と件数', () => {
    let doc = chooseAll(EMPTY_DOC, { A: 40, B: 30, C: 20 }, NOW);
    doc = moveNamed(moveNamed(doc, 'A', at(21), NOW), 'B', at(20, 10), NOW);
    expect(verdict(usable(doc, at(8), at(20))).detail).toBe('「A」と「B」');
    doc = moveNamed(doc, 'C', at(20, 40), NOW);
    expect(verdict(usable(doc, at(8), at(20))).detail).toBe('「A」と「B」など3件');
  });

  test('1件ずつなら入っても、全部は入らないなら、入りきらない', () => {
    let doc = chooseAll(EMPTY_DOC, { A: 40, B: 40 }, NOW);
    doc = moveNamed(moveNamed(doc, 'A', at(20), NOW), 'B', at(21), NOW);
    doc = usable(doc, at(8), at(10));
    expect(verdict(doc)).toMatchObject({ kind: 'unfit', action: null });
    expect(verdict(doc).unfit.map(({ item }) => item.content.name)).toEqual(['A', 'B']);
  });

  test('過ぎたものもあれば、入りきらないと出し、並べ直せる', () => {
    let doc = moveNamed(chooseAll(EMPTY_DOC, { A: 40, B: 30 }, NOW), 'A', at(21), NOW);
    const now = at(9, 45);
    doc = usable(doc, at(8), at(20), now);
    expect(verdict(doc, now)).toMatchObject({ kind: 'unfit', action: 'relay' });
    const again = operate(doc, now, (d) => placeAgain(d, WEDNESDAY, now, nextStamp()));
    expect(verdict(again, now).kind).toBe('fits');
  });

  test('入らないものと重なりが両方あれば、入りきらないと出し、空きに移せる', () => {
    let doc = chooseAll(EMPTY_DOC, { A: 40, B: 40, 長い: 900 }, NOW);
    doc = moveNamed(moveNamed(doc, 'A', at(12), NOW), 'B', at(12), NOW);
    expect(verdict(doc)).toMatchObject({ kind: 'unfit', action: 'move' });
  });
});

describe('R6: いまから並べ直す', () => {
  test('手で決めて、まだ過ぎていないものは動かさない。過ぎたものは自動に戻る', () => {
    let doc = chooseAll(EMPTY_DOC, { A: 30, B: 30, C: 30 }, NOW);
    doc = moveNamed(moveNamed(doc, 'A', at(17), NOW), 'B', at(9, 15), NOW);
    const now = at(10, 20);
    const again = operate(doc, now, (d) => placeAgain(d, WEDNESDAY, now, nextStamp()));
    expect(startsOf(again, now)).toEqual({ A: at(17), B: at(10, 20), C: at(10, 50) });
    expect(plan(again, now).tasks.map(({ isManual }) => isManual)).toEqual([true, false, false]);
  });

  test('重なりも一緒に直る', () => {
    let doc = chooseAll(EMPTY_DOC, { A: 30, B: 30, C: 30 }, NOW);
    doc = moveNamed(moveNamed(doc, 'B', at(17), NOW), 'C', at(17), NOW);
    const now = at(10, 20);
    expect(verdict(doc, now)).toMatchObject({
      kind: 'late',
      detail: '時間の重なりも2件あります',
      action: 'relay',
    });
    const again = operate(doc, now, (d) => placeAgain(d, WEDNESDAY, now, nextStamp()));
    expect(verdict(again, now).kind).toBe('fits');
    expect(startsOf(again, now).C).toBe(at(17));
  });
});

describe('R7: 完了', () => {
  test('元の時刻に残り、その時間は空きになって、ほかのものが入る', () => {
    const doc = completeNamed(example(), 'B', NOW);
    expect(stateOf(doc, 'B')).toBe('done');
    expect(startsOf(doc, NOW)).toEqual({
      A: at(9, 10),
      B: at(11),
      C: at(11),
      D: at(13),
      E: at(9, 25),
    });
    expect(verdict(doc)).toMatchObject({ kind: 'fits', detail: '空き 7時間' });
    // 取り消すと、元の並びに戻る
    expect(startsOf(reopen(doc, 'B'), NOW)).toEqual(startsOf(example(), NOW));
  });

  test('入らなかったものは、いまを5分に切り捨てた時刻から、時間の分だけ前に置く', () => {
    const doc = chooseAll(EMPTY_DOC, { 長い: 800, 短い: 30 }, NOW);
    expect(startsOf(completeNamed(doc, '長い', at(9, 13)), at(9, 13)).長い).toBe(0);
    const short = chooseAll(usable(EMPTY_DOC, at(8), at(9, 20)), { 短い: 30 }, NOW);
    expect(startsOf(short, NOW)).toEqual({ 短い: null });
    const done = completeNamed(short, '短い', at(9, 13));
    expect(startsOf(done, at(9, 13))).toEqual({ 短い: at(8, 40) });
    expect(verdict(done, at(9, 13)).kind).toBe('done');
    expect(startsOf(reopen(done, '短い', at(9, 13)), at(9, 13))).toEqual({ 短い: null });
  });

  test('手で決めたものを完了にして取り消しても、手で決めた時刻に戻る', () => {
    const moved = moveNamed(example(), 'B', at(17), NOW);
    const done = completeNamed(moved, 'B', NOW);
    expect(startsOf(done, NOW).B).toBe(at(17));
    expect(stateOf(reopen(done, 'B'), 'B')).toBe('manual');
  });

  test('すべて完了したら「全部終わりました」。仮の件数には、完了したものを数えない', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 30, B: 30 }, NOW);
    const one = completeNamed(doc, 'A', NOW);
    expect(verdict(one).kind).toBe('fits');
    expect(verdict(completeNamed(one, 'B', NOW))).toMatchObject({
      kind: 'done',
      headline: '今日やることは全部終わりました',
      detail: '空き 12時間50分',
      action: null,
    });
    const guess = operate(one, NOW, (d) => {
      const item = itemNamed(d, 'A');
      return writeContent(d, item, { ...item.content, estimated: true }, nextStamp());
    });
    expect(verdict(guess).detail).not.toContain('仮');
  });

  test('過ぎたものを完了にすると、過ぎたものに数えない', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 30 }, NOW);
    expect(verdict(doc, at(10)).kind).toBe('late');
    expect(verdict(completeNamed(doc, 'A', at(10)), at(10)).kind).toBe('done');
  });

  test('日付が変わると、今日の分から外れ、一覧には完了のまま残る', () => {
    const next = WEDNESDAY + 1;
    const doc = completeNamed(chooseAll(EMPTY_DOC, { A: 30, B: 30 }, NOW), 'A', NOW);
    const morning = settle(doc, next, at(8), nextStamp());
    expect(startsOf(morning, at(8), next)).toEqual({ B: at(8) });
    expect(itemNamed(morning, 'A').today?.done).toBeDefined();
  });

  test('時刻を決めて予定にすると完了も手の印も消え、同じ編集の中で戻せば元に戻る', () => {
    const doc = completeNamed(moveNamed(example(), 'B', at(17), NOW), 'B', NOW);
    const item = itemNamed(doc, 'B');
    const event = { ...item.content, start: at(18), date: WEDNESDAY };
    const asEvent = writeContent(doc, item, event, nextStamp());
    expect(itemNamed(asEvent, 'B').today).toMatchObject({ manual: undefined, done: undefined });
    const back = writeContent(asEvent, item, item.content, nextStamp());
    expect(startsOf(back, NOW)).toEqual(startsOf(doc, NOW));
    expect(stateOf(back, 'B')).toBe('done');
  });
});

describe('R14: 確定', () => {
  test('空きができたら、入らなかったものが入る', () => {
    const doc = lock(chooseAll(EMPTY_DOC, { A: 400, B: 300, C: 120 }, NOW), NOW);
    expect(startsOf(doc, NOW).C).toBeNull();
    expect(startsOf(drop(doc, 'A'), NOW)).toEqual({ B: at(15, 50), C: NOW });
  });

  test('時間を長くして重なっても、動かさずに「重なり」と出す', () => {
    const doc = resize(lock(example(), NOW), 'A', 30);
    expect(startsOf(doc, NOW)).toEqual(startsOf(example(), NOW));
    expect(stateOf(doc, 'A')).toBe('overlap');
    expect(stateOf(doc, 'E')).toBe('overlap');
  });

  test('時刻を入れると、その1件だけが変わる。「自動に戻す」も、その1件だけ', () => {
    const doc = moveNamed(lock(example(), NOW), 'A', at(20), NOW);
    expect(startsOf(doc, NOW)).toEqual({ ...startsOf(example(), NOW), A: at(20) });
    const back = operate(doc, NOW, (d) => clearStart(d, itemNamed(d, 'A'), nextStamp()));
    expect(startsOf(back, NOW)).toEqual(startsOf(example(), NOW));
  });

  test('解除すると、すぐに置き直す', () => {
    const doc = drop(lock(example(), NOW), 'A');
    expect(startsOf(lock(doc, NOW, false), NOW)).toEqual(startsOf(drop(example(), 'A'), NOW));
  });

  test('過ぎたものがあるときは、過ぎたものと重なったものだけを移す', () => {
    const now = at(9, 40);
    let doc = lock(example(), NOW);
    doc = resize(doc, 'C', 60, now);
    doc = operate(writeEvent(doc, '来客', at(13, 30), at(14)), now);
    // A と E が過ぎ、C は来客と重なる
    expect(verdict(doc, at(9, 50))).toMatchObject({ kind: 'late', action: 'move' });
    const before = startsOf(doc, at(9, 50));
    const after = startsOf(moveAllToFree(doc, at(9, 50)), at(9, 50));
    expect({ B: after.B, D: after.D }).toEqual({ B: before.B, D: before.D });
    // 過ぎたものが先。C は、最後に、残った空きへ
    expect(after).toMatchObject({ A: at(11, 40), E: at(14), C: at(17, 30) });
    expect(verdict(moveAllToFree(doc, at(9, 50)), at(9, 50)).kind).toBe('fits');
  });

  test('日付が変わると解除され、いまから後に並び直る', () => {
    const next = WEDNESDAY + 1;
    const doc = lock(chooseAll(EMPTY_DOC, { A: 30, B: 30 }, NOW), NOW);
    expect(isLockedOn(doc, WEDNESDAY)).toBe(true);
    expect(isLockedOn(doc, next)).toBe(false);
    expect(startsOf(settle(doc, next, at(8), nextStamp()), at(8), next)).toEqual({
      A: at(8),
      B: at(8, 30),
    });
  });
});

describe('元に戻す', () => {
  /** 画面と同じように、操作の前に戻す */
  const undo = (current: Doc, before: Doc, after: Doc, name?: string) =>
    operate(current, NOW, (d) => {
      let doc = restoreLock(d, before, after, nextStamp());
      if (name) doc = restoreToday(doc, itemNamed(before, name), nextStamp());
      return restoreSlots(doc, before, after, nextStamp());
    });

  test('動かしたのを戻すと、自動で動いたほかのものも戻る', () => {
    const before = example();
    const after = moveNamed(before, 'C', at(11, 40), NOW);
    const back = undo(after, before, after, 'C');
    expect(startsOf(back, NOW)).toEqual(startsOf(before, NOW));
    expect(stateOf(back, 'C')).toBeNull();
  });

  test('解除を戻すと、確定も、前の時刻も戻る', () => {
    const before = drop(lock(example(), NOW), 'A');
    const after = lock(before, NOW, false);
    const back = undo(after, before, after);
    expect(isLockedOn(back, WEDNESDAY)).toBe(true);
    expect(startsOf(back, NOW)).toEqual(startsOf(before, NOW));
  });

  test('確定の後に外したのを戻すと、空いた所に入ったものも、入らないに戻る', () => {
    const before = lock(chooseAll(EMPTY_DOC, { A: 400, B: 300, C: 120 }, NOW), NOW);
    const after = drop(before, 'A');
    expect(startsOf(undo(after, before, after, 'A'), NOW)).toEqual(startsOf(before, NOW));
  });

  test('その間に別のタブが確定したら、ほかの時刻は動かさない', () => {
    const before = example();
    const after = drop(before, 'A');
    const locked = lock(after, NOW);
    const back = undo(locked, before, after, 'A');
    expect(startsOf(back, NOW)).toEqual({ ...startsOf(after, NOW), A: at(9, 10) });
  });
});

describe('R9・R14: 別々に変えた内容を合わせる', () => {
  test('片方で名前を直し、もう片方で完了にしたら、両方残る', () => {
    const base = example();
    const left = operate(base, NOW, (d) => {
      const item = itemNamed(d, 'B');
      return writeContent(d, item, { ...item.content, name: 'B2' }, nextStamp());
    });
    const right = completeNamed(base, 'B', NOW);
    const merged = mergeDocs(left, right);
    expect(sameDoc(merged, mergeDocs(right, left))).toBe(true);
    expect(itemNamed(merged, 'B2').today?.done).toBeDefined();
  });

  test('確定は、後から変えたほうを残す。一度も変えていなければ負ける', () => {
    const base = example();
    const locked = lock(base, NOW);
    const unlocked = lock(locked, NOW, false);
    for (const [a, b, expected] of [
      [base, locked, true],
      [locked, unlocked, false],
    ] as const) {
      expect(isLockedOn(mergeDocs(a, b), WEDNESDAY)).toBe(expected);
      expect(isLockedOn(mergeDocs(b, a), WEDNESDAY)).toBe(expected);
    }
  });

  test('確定を知らないタブが、後からほかのものを置き直していても、確定した時刻を残す', () => {
    const base = example();
    const locked = lock(base, NOW);
    const other = chooseNamed(drop(write(base, 'F', 25), 'A'), 'F', NOW);
    expect(startsOf(other, NOW).B).toBe(at(9, 10));
    const merged = settle(mergeDocs(locked, other), WEDNESDAY, NOW, nextStamp());
    expect(startsOf(merged, NOW)).toMatchObject({
      B: at(11),
      C: at(13),
      D: at(15, 30),
      E: at(9, 25),
    });
  });

  test('確定した後に2つのタブで同時に選んで重なったら、動かさずに「重なり」と出す', () => {
    const base = lock(write(write(EMPTY_DOC, 'A', 30), 'B', 40), NOW);
    const [left, right] = [chooseNamed(base, 'A', NOW), chooseNamed(base, 'B', NOW)];
    const merged = settle(mergeDocs(left, right), WEDNESDAY, NOW, nextStamp());
    expect(startsOf(merged, NOW)).toEqual({ A: NOW, B: NOW });
    expect(verdict(merged).kind).toBe('overlap');
  });
});

describe('R9: 保存した内容', () => {
  test('新しい値を書いて読むと、同じ内容になる。壊れた値は読まない', () => {
    const doc = lock(completeNamed(moveNamed(example(), 'B', at(17), NOW), 'A', NOW), NOW);
    const text = JSON.stringify(doc);
    expect(sameDoc(parseDoc(text) as Doc, doc)).toBe(true);
    const broken = JSON.parse(text) as { lock: unknown; items: Item[] };
    expect(parseDoc(JSON.stringify({ ...broken, lock: { day: 1 } }))).toBeNull();
    for (const key of ['manual', 'done']) {
      const items = broken.items.map((item) => ({ ...item, today: { at: 1, [key]: { day: 1 } } }));
      expect(parseDoc(JSON.stringify({ ...broken, items }))).toBeNull();
    }
  });

  test('T3 で保存した内容を、失わずに読める', () => {
    const { items, deleted } = example();
    const old = { version: 1, items, deleted };
    const doc = parseDoc(JSON.stringify(old)) as Doc;
    expect(startsOf(doc, NOW)).toEqual(startsOf(example(), NOW));
    expect(isLockedOn(doc, WEDNESDAY)).toBe(false);
    expect(settle(doc, WEDNESDAY, NOW, nextStamp())).toBe(doc);
  });
});

// 組み合わせが多く、ほかのテストと同時に動くと、5秒を超えることがある
describe('でたらめに作った組み合わせ', { timeout: 30_000 }, () => {
  const MINUTES = [1, 5, 7, 15, 20, 30, 45, 60, 90, 120, 200, 400];
  type Random = ReturnType<typeof createRandom>;
  const isWish = (item: Item) => item.content.start === undefined;
  /** 操作を1つ選ぶ。自分から時刻を変えたものの番号を、一緒に返す */
  const step = (doc: Doc, random: Random, now: number, day = WEDNESDAY) => {
    const name = `n${nextStamp()}`;
    const minutes = random.pick(MINUTES);
    const item = random.pick(doc.items);
    const wish = random.pick(doc.items.filter(isWish));
    const chosen = random.pick(plan(doc, now, day).tasks)?.item;
    const start = random.int(at(7) / 5, at(22) / 5) * 5;
    const stamp = nextStamp();
    const act = (change: (d: Doc) => Doc, touched?: Item) => ({
      doc: operate(doc, now, change, day),
      touched: touched?.id,
    });
    switch (random.int(0, 11)) {
      case 0:
        return act((d) => writeEvent(d, name, start, Math.min(start + minutes, at(23, 59)), day));
      case 1:
      case 2:
        if (wish) return act((d) => choose(d, wish, day, stamp), wish);
        break;
      case 3:
        if (chosen) return act((d) => unchoose(d, [chosen], stamp), chosen);
        break;
      case 4:
        if (item) return act((d) => writeContent(d, item, { ...item.content, minutes }, stamp));
        break;
      case 5:
        return act((d) =>
          setDayWindow(d, random.int(at(6), at(10)), random.int(at(15), at(23)), stamp),
        );
      case 6:
        if (item && random.int(0, 1)) return act((d) => deleteItem(d, item.id, stamp), item);
        break;
      case 7:
      case 8:
        if (chosen && !chosen.today.done)
          return act((d) => setStart(d, chosen, day, start, stamp), chosen);
        break;
      case 9:
        if (chosen)
          return act((d) =>
            chosen.today.done
              ? setDone(d, chosen, undefined, stamp)
              : complete(d, chosen, day, now, stamp),
          );
        break;
      case 10:
        if (item && !isWish(item))
          return act((d) =>
            item.today?.skippedOn === undefined
              ? skipToday(d, item, day, stamp)
              : bringBack(d, item, stamp),
          );
        break;
      default:
        if (chosen && !chosen.today.done) return act((d) => clearStart(d, chosen, stamp), chosen);
    }
    return act((d) => write(d, name, minutes));
  };
  const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
  const startsById = (doc: Doc, now: number) =>
    new Map(plan(doc, now).tasks.map(({ item, start }) => [item.id, start]));
  const pass = (now: number, random: Random) =>
    Math.min(at(23, 59), now + random.pick([0, 0, 0, 1, 7, 60]));

  test('R14: 確定した後は、何をしても、ほかのものの時刻が1つも変わらない', () => {
    let compared = 0;
    for (const seed of seeds) {
      const random = createRandom(seed);
      let doc = EMPTY_DOC;
      let now = at(8) + random.int(0, 120);
      for (let i = 0; i < 20; i++) doc = step(doc, random, now).doc;
      doc = lock(doc, now);
      for (let i = 0; i < 40; i++) {
        const before = startsById(doc, now);
        const later = pass(now, random);
        expect(startsById(settle(doc, WEDNESDAY, later, nextStamp()), later)).toEqual(before);
        now = later;
        const next = step(doc, random, now);
        const after = startsById(next.doc, now);
        for (const [id, start] of before) {
          if (start === null || id === next.touched || !after.has(id)) continue;
          // 完了を取り消して、元から時刻がなかったものは、空きに入り直す
          const was = doc.items.find((item) => item.id === id);
          if (was?.today?.done && !next.doc.items.find((item) => item.id === id)?.today?.done) {
            if (was.slot?.start === null) continue;
          }
          expect(after.get(id), `seed ${seed}, ${i}`).toBe(start);
          compared++;
        }
        doc = next.doc;
      }
    }
    expect(compared).toBeGreaterThan(5000);
  });

  test('R6: 空き、判定、ボタンの結果が、いつも食い違わない', () => {
    const seen = new Set<string>();
    for (const seed of seeds) {
      const random = createRandom(seed + 1000);
      let doc = EMPTY_DOC;
      let now = at(8) + random.int(0, 120);
      for (let i = 0; i < 50; i++) {
        doc = step(doc, random, now).doc;
        if (!random.int(0, 9)) doc = lock(doc, now, !isLockedOn(doc, WEDNESDAY));
        now = pass(now, random);
        const where = `seed ${seed}, ${i}`;
        const current = plan(doc, now);
        const { tasks, blocks, usable: day } = current;
        const { kind, action, advice, unfit } = current.verdict;
        seen.add(kind);

        // 仕様の表を、別の書き方で確かめる
        const live = tasks.filter(({ item }) => !item.today.done);
        const spans = live.flatMap((task) =>
          task.start === null
            ? []
            : [{ task, start: task.start, end: task.start + task.item.content.minutes }],
        );
        const events = blocks.filter((block) => !block.task);
        const late = spans.filter(({ end }) => end <= now);
        const ahead = spans.filter(({ end }) => end > now);
        const outside = ahead.filter(({ start, end }) => start < day.start || end > day.end);
        const hits = ahead.filter(
          (span) =>
            events.some((other) => overlaps(span, other)) ||
            ahead.some((other) => other !== span && overlaps(span, other)),
        );
        const unplaced = live.length - spans.length;
        const expected =
          unplaced || outside.length
            ? unplaced || late.length
              ? ['unfit']
              : ['outside', 'unfit']
            : late.length
              ? ['late']
              : hits.length
                ? ['overlap']
                : !tasks.length
                  ? ['empty']
                  : live.length
                    ? ['fits']
                    : ['done'];
        expect(expected, where).toContain(kind);
        const button = late.length
          ? isLockedOn(doc, WEDNESDAY)
            ? 'move'
            : 'relay'
          : hits.length || kind === 'outside'
            ? 'move'
            : null;
        expect(action, where).toBe(button);
        expect(unfit.length, where).toBe(kind === 'unfit' ? unplaced + outside.length : 0);

        // 空きの1分ずつを数えて、比べる
        const busy = [...events, ...spans];
        let minutes = 0;
        for (let time = Math.max(now, day.start); time < day.end; time++) {
          if (!busy.some(({ start, end }) => start <= time && time < end)) minutes++;
        }
        expect(total(current), where).toBe(minutes);

        // 時間が過ぎただけ、合わせただけでは、何も動かない
        expect(settle(doc, WEDNESDAY, now, nextStamp()), where).toBe(doc);

        // 選ぶ前の「入らない」は、選んだ結果と同じ
        const trial = random.int(1, 300);
        const chosen = chooseAll(doc, { ためし: trial }, now);
        expect(startsOf(chosen, now)['ためし'] === null, where).toBe(trial > current.room);

        if (advice.length) {
          const removed = operate(doc, now, (d) =>
            unchoose(
              d,
              advice.map(({ item }) => item),
              nextStamp(),
            ),
          );
          expect(['fits', 'empty', 'done'], where).toContain(plan(removed, now).verdict.kind);
        }
        if (action) {
          const fix = action === 'move' ? moveToFree : placeAgain;
          const fixed = operate(doc, now, (d) => fix(d, WEDNESDAY, now, nextStamp()));
          const result = plan(fixed, now);
          // 押した後に残るのは、入らないものだけ
          expect(
            result.tasks.filter(({ state }) => state === 'late' || state === 'overlap'),
            where,
          ).toEqual([]);
          expect(
            result.tasks.some(({ isOutside }) => isOutside),
            where,
          ).toBe(false);
          if (kind === 'outside') {
            const after = startsById(fixed, now);
            for (const { task } of outside) expect(after.get(task.item.id), where).not.toBeNull();
          }
          if (isLockedOn(doc, WEDNESDAY)) {
            const after = startsById(fixed, now);
            const problems = new Set([...late, ...hits, ...outside].map(({ task }) => task));
            for (const { task, start } of ahead)
              if (!problems.has(task)) expect(after.get(task.item.id), where).toBe(start);
          }
        }
      }
    }
    expect([...seen].sort()).toEqual([
      'done',
      'empty',
      'fits',
      'late',
      'outside',
      'overlap',
      'unfit',
    ]);
  });

  test('R14: 確定したタブと、別に操作したタブを合わせても、触っていないものは動かない', () => {
    let compared = 0;
    for (const seed of seeds) {
      for (const knows of [true, false]) {
        const random = createRandom(seed + 2000);
        const now = NOW;
        let base = example();
        for (let i = 0; i < 10; i++) base = step(base, random, now).doc;
        let left = lock(base, now);
        let right = knows ? left : base;
        const confirmed = startsById(left, now);
        const touched = new Set<string | undefined>();
        for (let i = 0; i < 4; i++) {
          const next = step(right, random, now);
          right = next.doc;
          touched.add(next.touched);
        }
        for (let i = 0; i < 2; i++) {
          left = settle(mergeDocs(left, right), WEDNESDAY, now, nextStamp());
          right = settle(mergeDocs(right, left), WEDNESDAY, now, nextStamp());
        }
        expect(sameDoc(left, right), `seed ${seed}`).toBe(true);
        const after = startsById(left, now);
        for (const [id, start] of confirmed) {
          const [was, is] = [base, left].map((doc) => doc.items.find((item) => item.id === id));
          if (start === null || touched.has(id) || !after.has(id)) continue;
          if (was?.today?.at !== is?.today?.at) continue;
          expect(after.get(id), `seed ${seed}`).toBe(start);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(300);
  });

  const isManualOn = (doc: Doc, day: number, now: number) =>
    new Map(plan(doc, now, day).tasks.map(({ item, isManual }) => [item.id, isManual]));

  test('R5: 何日たっても、手で決めた時刻を使うのは、それまで使っていて、過ぎていないときだけ', () => {
    let [kept, spent, checked] = [0, 0, 0];
    for (const seed of seeds) {
      const random = createRandom(seed + 3000);
      let doc = EMPTY_DOC;
      let day = WEDNESDAY;
      let now = at(8);
      for (let i = 0; i < 60; i++) {
        const where = `seed ${seed}, ${i}`;
        if (random.int(0, 4)) {
          const next = step(doc, random, now, day);
          // 自分で触ったもののほかは、使っているかどうかが変わらない
          const [before, after] = [isManualOn(doc, day, now), isManualOn(next.doc, day, now)];
          for (const [id, isManual] of after) {
            const [was, is] = [doc, next.doc].map((d) => d.items.find((item) => item.id === id));
            if (id === next.touched || was?.today?.done || is?.today?.done) continue;
            if (before.has(id)) expect(isManual, where).toBe(before.get(id));
            checked++;
          }
          doc = next.doc;
          now = pass(now, random);
          continue;
        }
        const before = plan(doc, now, day).tasks;
        day += random.pick([1, 1, 1, 2]);
        now = random.int(at(6), at(20));
        const settled = settle(doc, day, now, nextStamp());
        for (const item of settled.items)
          expect(item.today, where).toBe(doc.items.find(({ id }) => id === item.id)?.today);
        const after = plan(settled, now, day).tasks;
        for (const task of before) {
          const { manual, done } = task.item.today;
          if (done) continue;
          const isUsable = task.isManual && (manual?.start ?? 0) + task.item.content.minutes > now;
          const result = after.find(({ item }) => item.id === task.item.id);
          expect(result?.isManual, where).toBe(isUsable);
          if (isUsable) expect(result?.start, where).toBe(manual?.start);
          else if (result?.start != null) expect(result.start, where).toBeGreaterThanOrEqual(now);
          if (isUsable) kept++;
          else if (manual) spent++;
        }
        doc = settled;
      }
    }
    expect(Math.min(kept, spent)).toBeGreaterThan(100);
    expect(checked).toBeGreaterThan(2000);
  });

  test('R5・R9: 2つのタブや端末が、違う順に次の日になっても、同じ結果になり、よみがえらない', () => {
    let watched = 0;
    for (const seed of seeds) {
      const random = createRandom(seed + 4000);
      let base = example();
      for (const name of ['A', 'B', 'C', 'E'])
        base = moveNamed(base, name, random.int(at(8) / 5, at(21) / 5) * 5, NOW);
      for (let i = 0; i < 3; i++) base = step(base, random, NOW).doc;
      const tabs = [0, 1].map(() => ({ doc: base, day: WEDNESDAY }));
      /** 使わなくなった、手で決めた時刻 */
      const gone = new Set<string>();
      const keyOf = ({ id, today }: Item) => `${id} ${today?.placedAt}`;
      const watch = (doc: Doc, day: number, now: number, where: string) => {
        for (const { item, isManual } of plan(doc, now, day).tasks) {
          const { manual, done } = item.today;
          if (!manual || done || manual.day >= day) continue;
          if (isManual) expect(gone.has(keyOf(item)), where).toBe(false);
          else gone.add(keyOf(item));
          watched++;
        }
      };
      for (let day = WEDNESDAY + 1; day < WEDNESDAY + 5; day++) {
        const where = `seed ${seed}, ${day}`;
        const now = random.int(at(6), at(20));
        const [first, second] = random.int(0, 1) ? [0, 1] : [1, 0];
        const [early, late] = [tabs[first], tabs[second]] as [
          (typeof tabs)[number],
          (typeof tabs)[number],
        ];
        // 別々に変えた後、どちらが先に新しい日になっても、合わせた時間割は同じ
        const ends = [
          [early.doc, late.doc],
          [late.doc, early.doc],
        ].map(([one, other]) => {
          const opened = settle(one as Doc, day, now, nextStamp());
          return settle(mergeDocs(other as Doc, opened), day, now, nextStamp());
        });
        const [one, other] = ends.map((doc) =>
          plan(doc, now, day).tasks.map(({ item, start, state }) => [item.id, start, state]),
        );
        expect(one, where).toEqual(other);

        // 片方だけが新しい日になり、もう片方は、前の日のまま操作する
        early.day = day;
        early.doc = settle(early.doc, day, now, nextStamp());
        watch(early.doc, day, now, where);
        if (random.int(0, 1)) early.doc = step(early.doc, random, now, day).doc;
        if (random.int(0, 1)) late.doc = mergeDocs(late.doc, early.doc);
        for (let i = random.int(0, 2); i > 0; i--)
          late.doc = step(late.doc, random, at(23, 59), late.day).doc;
        if (!random.int(0, 3))
          late.doc = operate(
            late.doc,
            at(23, 59),
            (d) => setLock(d, late.day, nextStamp()),
            late.day,
          );
        late.day = day;
        const merged = mergeDocs(early.doc, late.doc);
        expect(sameDoc(merged, mergeDocs(late.doc, early.doc)), where).toBe(true);
        early.doc = settle(merged, day, now, nextStamp());
        late.doc = settle(mergeDocs(late.doc, early.doc), day, now, nextStamp());
        expect(sameDoc(early.doc, late.doc), where).toBe(true);
        watch(early.doc, day, now, where);
        // 合わせないまま、それぞれで操作する
        for (const tab of tabs)
          for (let i = random.int(0, 1); i > 0; i--) tab.doc = step(tab.doc, random, now, day).doc;
      }
    }
    expect(watched).toBeGreaterThan(1000);
  });
});

const isPlain = (item: Item) => item.content.start === undefined;

test('200件を選んでいて、多くが重なっていても、判定と「空きに移す」がすぐに終わる', () => {
  let doc = withExampleEvents();
  for (let i = 0; i < 200; i++) doc = write(doc, `項目${i}`, 5 + (i % 7) * 5);
  for (const item of [...doc.items].filter(isPlain)) {
    doc = choose(doc, item, WEDNESDAY, nextStamp());
    doc = setStart(doc, item, WEDNESDAY, at(21, 55), nextStamp());
  }
  // ほかのテストと同時に動いて遅くなった分を除くため、一番速い回で比べる
  const took = [1, 2, 3].map(() => {
    const before = performance.now();
    const arranged = arrange(doc, WEDNESDAY, NOW, nextStamp());
    plan(arranged);
    moveAllToFree(arranged, NOW);
    return performance.now() - before;
  });
  expect(Math.min(...took)).toBeLessThan(500);
});
