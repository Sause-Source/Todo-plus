import { describe, expect, test } from 'vitest';
import {
  addItem,
  choose,
  deleteItem,
  type Doc,
  EMPTY_DOC,
  mergeDocs,
  restoreToday,
  sameDoc,
  setDayWindow,
  unchoose,
  writeContent,
} from '../../../src/todo/items';
import {
  arrange,
  makePlan,
  placeAgain,
  type Plan,
  restoreSlots,
  settle,
} from '../../../src/todo/plan';
import { overlaps } from '../../../src/todo/schedule';
import {
  at,
  chooseAll,
  chooseNamed,
  createRandom,
  itemNamed,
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
const drop = (doc: Doc, name: string, now: number) =>
  operate(doc, now, (d) => unchoose(d, [itemNamed(d, name)], nextStamp()));
const plan = (doc: Doc, now = NOW, day = WEDNESDAY) => makePlan(doc, day, now);
const verdict = (doc: Doc, now = NOW) => plan(doc, now).verdict;
const total = ({ free }: Plan) => free.reduce((sum, { start, end }) => sum + end - start, 0);
const names = (tasks: { item: { content: { name: string } } }[]) =>
  tasks.map(({ item }) => item.content.name);

describe('R4: 「配置の決まり」の例', () => {
  test('選んだ順に、最も早い空きに入る', () => {
    const doc = example();
    expect(startsOf(doc, NOW)).toEqual({
      A: at(9, 10),
      B: at(11),
      C: at(13),
      D: at(15, 30),
      E: at(9, 25),
    });
    expect(verdict(doc)).toMatchObject({
      kind: 'fits',
      headline: '今日中に収まります',
      detail: '空き 6時間20分',
    });
  });

  test('続けて A を外すと、残りが選んだ順に置き直される', () => {
    expect(startsOf(drop(example(), 'A', NOW), NOW)).toEqual({
      B: at(9, 10),
      C: at(11),
      D: at(13),
      E: at(15, 30),
    });
  });

  test('10:20になっても誰も動かず、A と E が過ぎる。並べ直すと、いまから後に入る', () => {
    const now = at(10, 20);
    const doc = example();
    expect(settle(doc, WEDNESDAY, now, nextStamp())).toBe(doc);
    expect(names(plan(doc, now).tasks.filter((task) => task.state === 'late'))).toEqual(['A', 'E']);
    expect(verdict(doc, now)).toMatchObject({
      kind: 'late',
      headline: '2件が時間を過ぎています',
      detail: '未完了のまま残っています',
    });

    const again = operate(doc, now, (d) => placeAgain(d, WEDNESDAY, now, nextStamp()));
    expect(startsOf(again, now)).toEqual({
      A: at(11),
      B: at(11, 15),
      C: at(13),
      D: at(15, 30),
      E: at(13, 45),
    });
    expect(verdict(again, now).kind).toBe('fits');
  });
});

describe('R4: 置く場所', () => {
  test('分けない。続けて入る所がなければ「入らない」', () => {
    const doc = chooseAll(withExampleEvents(), { 長い: 391 }, NOW);
    expect(startsOf(doc, NOW)).toEqual({ 長い: null });
    expect(plan(doc).tasks[0]?.state).toBe('unplaced');
  });

  test('始まったものは動かさない。外して選び直したら、いまから後に置く', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 60, B: 30 }, NOW);
    const later = operate(write(doc, 'C', 10), at(9, 20), (d) =>
      choose(d, itemNamed(d, 'C'), WEDNESDAY, nextStamp()),
    );
    expect(startsOf(later, at(9, 20))).toEqual({ A: at(9, 10), B: at(10, 10), C: at(10, 40) });
    const again = chooseNamed(drop(later, 'A', at(9, 20)), 'A', at(9, 20));
    expect(startsOf(again, at(9, 20))).toEqual({ B: at(9, 20), C: at(9, 50), A: at(10) });
  });

  test('時間、予定、使える時間を変えると、始まっていないものが置き直される', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 60, B: 30 }, NOW);
    const longer = operate(doc, NOW, (d) => {
      const a = itemNamed(d, 'A');
      return writeContent(d, a, { ...a.content, minutes: 90 }, nextStamp());
    });
    expect(startsOf(longer, NOW)).toEqual({ A: at(9, 10), B: at(10, 40) });
    const withEvent = operate(writeEvent(doc, '来客', at(9), at(12)), NOW);
    expect(startsOf(withEvent, NOW)).toEqual({ A: at(12), B: at(13) });
    const deleted = operate(withEvent, NOW, (d) => deleteItem(d, '来客', nextStamp()));
    expect(startsOf(deleted, NOW)).toEqual({ A: at(9, 10), B: at(10, 10) });
    const late = operate(doc, NOW, (d) => setDayWindow(d, at(13), at(14), nextStamp()));
    expect(startsOf(late, NOW)).toEqual({ A: at(13), B: null });
  });

  test('変わらなければ、同じ内容をそのまま返す', () => {
    const doc = example();
    expect(arrange(doc, WEDNESDAY, NOW, 99999)).toBe(doc);
  });
});

describe('日付が変わったとき', () => {
  const next = WEDNESDAY + 1;

  test('選んだまま、選んだ順に、新しい日のいまから後に並び直る', () => {
    const doc = chooseAll(withExampleEvents(), EXAMPLE, NOW);
    const morning = settle(doc, next, at(7), nextStamp());
    // 予定は水曜だけのもの
    expect(startsOf(morning, at(7), next)).toEqual({
      A: at(8),
      B: at(8, 15),
      C: at(8, 55),
      D: at(9, 40),
      E: at(11, 40),
    });
    expect(startsOf(settle(doc, next, at(12, 2), nextStamp()), at(12, 2), next).A).toBe(at(12, 5));
  });

  test('ほかのタブが先に新しい日にしていたら、前の日の画面からは置き直さない', () => {
    const doc = settle(example(), next, at(8), nextStamp());
    expect(settle(doc, WEDNESDAY, at(23, 59), nextStamp())).toBe(doc);
  });
});

describe('元に戻す', () => {
  const undone = (before: Doc, after: Doc, name: string, now: number) =>
    operate(after, now, (d) =>
      restoreSlots(
        restoreToday(d, itemNamed(before, name), nextStamp()),
        before,
        after,
        nextStamp(),
      ),
    );

  test('外したのを戻すと、ほかのものの時刻も、選んだ順も元に戻る', () => {
    const before = example();
    const after = undone(before, drop(before, 'A', NOW), 'A', NOW);
    expect(startsOf(after, NOW)).toEqual(startsOf(before, NOW));
    expect(names(plan(after).tasks)).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  test('外した後に始まったものがあっても、重ならずに元に戻る', () => {
    const before = example();
    const now = at(9, 12);
    const dropped = drop(before, 'A', now);
    expect(startsOf(dropped, now).B).toBe(at(9, 15));
    const after = undone(before, dropped, 'A', at(9, 16));
    expect(startsOf(after, at(9, 16))).toEqual(startsOf(before, NOW));
    expect(verdict(after, at(9, 16)).kind).toBe('fits');
  });

  test('並べ直したのを戻すと、過ぎた時刻に戻る', () => {
    const before = example();
    const now = at(10, 20);
    const again = operate(before, now, (d) => placeAgain(d, WEDNESDAY, now, nextStamp()));
    const after = operate(again, now, (d) =>
      restoreSlots(
        plan(before, now).tasks.reduce((all, { item }) => restoreToday(all, item, nextStamp()), d),
        before,
        again,
        nextStamp(),
      ),
    );
    expect(startsOf(after, now)).toEqual(startsOf(before, now));
    expect(verdict(after, now).kind).toBe('late');
  });
});

describe('R6: 判定', () => {
  test('何も選んでいない', () => {
    expect(verdict(withExampleEvents())).toMatchObject({
      kind: 'empty',
      headline: 'まだ何も選んでいません',
      detail: '22:00までに使える時間 10時間20分',
    });
    expect(verdict(EMPTY_DOC, at(22))).toMatchObject({
      kind: 'empty',
      detail: '今日の空き時間はもうありません',
    });
  });

  test('仮の時間のものがあれば、件数を足す', () => {
    const doc = operate(
      addItem(EMPTY_DOC, { name: 'A', minutes: 30, estimated: true }, nextStamp(), 'A'),
      NOW,
      (d) => choose(d, itemNamed(d, 'A'), WEDNESDAY, nextStamp()),
    );
    expect(verdict(doc).detail).toBe('空き 12時間20分（1件は仮の30分で計算）');
    expect(verdict(chooseAll(doc, { 長い: 900 }, NOW)).detail).toBe(
      '続けて空いているのは最長 12時間20分（1件は仮の30分で計算）',
    );
  });

  test('入らないものがあれば、最長の空きと、1件外せば収まるものを出す', () => {
    const doc = chooseAll(EMPTY_DOC, { 映画: 120, 掃除: 600, 本棚: 90 }, NOW);
    // 映画 9:10、掃除 11:10〜21:10、本棚は入らない
    expect(verdict(doc)).toMatchObject({
      kind: 'unfit',
      headline: '今日中に入りきりません',
      detail: '続けて空いているのは最長 50分',
    });
    expect(names(verdict(doc).unfit)).toEqual(['本棚']);
    expect(names(verdict(doc).advice)).toEqual(['本棚']);
  });

  test('空きが5分未満なら、そう書く', () => {
    const doc = chooseAll(EMPTY_DOC, { 一日: 767, 本棚: 90 }, NOW);
    expect(verdict(doc).detail).toBe('空いている時間がありません');
  });

  test('勧めは、入らないもの、短いもの、後から選んだものの順に選ぶ', () => {
    const two = chooseAll(EMPTY_DOC, { 大: 660, 甲: 90, 乙: 90 }, NOW);
    // 大 11時間、甲 1時間30分、乙は入らない。乙を外せば収まる
    expect(names(verdict(two).advice)).toEqual(['乙']);
    // 入らない2件は、1件ずつ外しても足りない。大を外せば収まる
    const three = chooseAll(EMPTY_DOC, { 大: 660, 小: 60, 甲: 90, 乙: 90 }, NOW);
    expect(names(verdict(three).unfit)).toEqual(['甲', '乙']);
    expect(names(verdict(three).advice)).toEqual(['大']);
    // 1件では足りなければ、入らないものすべて
    const many = chooseAll(EMPTY_DOC, { 大: 660, 中: 90, 甲: 700, 乙: 690 }, NOW);
    expect(names(verdict(many).advice)).toEqual(['甲', '乙']);
  });

  test('外せば収まるものが複数あるなら、短いほう、同じ長さなら後から選んだほう', () => {
    const until = (end: number) =>
      operate(EMPTY_DOC, NOW, (d) => setDayWindow(d, at(8), end, nextStamp()));
    // 9:10から2時間10分。甲と乙が入り、丙と丁は入らない
    const same = chooseAll(until(at(11, 20)), { 甲: 60, 乙: 60, 丙: 30, 丁: 30 }, NOW);
    expect(names(verdict(same).unfit)).toEqual(['丙', '丁']);
    expect(names(verdict(same).advice)).toEqual(['乙']);
    const shorter = chooseAll(until(at(11, 25)), { 甲: 60, 乙: 65, 丙: 30, 丁: 30 }, NOW);
    expect(names(verdict(shorter).advice)).toEqual(['甲']);
  });

  test('過ぎたものと入らないものが両方あれば、入りきらないと出し、並べ直せる。勧めは出さない', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 15, 長い: 900 }, NOW);
    expect(verdict(doc, at(9, 30))).toMatchObject({
      kind: 'unfit',
      action: 'relay',
      advice: [],
    });
    expect(verdict(doc).action).toBeNull();
  });

  test('始まったタスクに予定を重ねると、重なりを知らせる', () => {
    const now = at(9, 20);
    const doc = chooseAll(EMPTY_DOC, { 部屋の片づけ: 60 }, NOW);
    const one = operate(writeEvent(doc, '来客', at(9, 30), at(10)), now);
    expect(startsOf(one, now)).toEqual({ 部屋の片づけ: at(9, 10) });
    expect(plan(one, now).tasks[0]?.state).toBe('overlap');
    expect(verdict(one, now)).toMatchObject({
      kind: 'overlap',
      headline: '時間が重なっています',
      detail: '「部屋の片づけ」と「来客」',
    });
    // 時間を過ぎたら、重なりでなく、過ぎたものとして数える
    expect(verdict(one, at(10, 10))).toMatchObject({
      kind: 'late',
      detail: '未完了のまま残っています',
    });
  });

  test('重なっていた相手が時間を過ぎたら、残ったほうは「重なり」にしない', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 10, B: 30 }, NOW);
    const now = at(9, 25);
    const longer = operate(doc, now, (d) => {
      const a = itemNamed(d, 'A');
      return writeContent(d, a, { ...a.content, minutes: 20 }, nextStamp());
    });
    expect(plan(longer, now).tasks.map(({ state }) => state)).toEqual(['overlap', 'overlap']);
    expect(verdict(longer, now).detail).toBe('「A」と「B」');
    expect(plan(longer, at(9, 31)).tasks.map(({ state }) => state)).toEqual(['late', null]);
  });

  test('過ぎたものと重なりが両方あれば、重なりも数える', () => {
    const doc = chooseAll(EMPTY_DOC, { A: 5, B: 60 }, NOW);
    const now = at(9, 20);
    const hit = operate(writeEvent(doc, '来客', at(9, 30), at(10)), now);
    expect(verdict(hit, now)).toMatchObject({
      kind: 'late',
      headline: '1件が時間を過ぎています',
      detail: '時間の重なりも1件あります',
    });
  });

  test.each([
    ['おわり', at(8), at(9, 30)],
    ['はじまり', at(9, 30), at(10, 25)],
  ])('使える時間の%sの外に出て、移せる空きもないものは、入りきらない', (_, start, end) => {
    const doc = chooseAll(EMPTY_DOC, { A: 60 }, NOW);
    const now = at(9, 20);
    const changed = operate(doc, now, (d) => setDayWindow(d, start, end, nextStamp()));
    expect(plan(changed, now).tasks[0]).toMatchObject({ start: NOW, state: 'outside' });
    expect(verdict(changed, now).kind).toBe('unfit');
    expect(names(verdict(changed, now).unfit)).toEqual(['A']);
    expect(names(verdict(changed, now).advice)).toEqual(['A']);
  });
});

describe('R9: 別々に選んだ内容を合わせる', () => {
  test('どちらも選ばれ、重ならずに並ぶ。どちらから合わせても同じ', () => {
    const base = write(write(EMPTY_DOC, 'A', 30), 'B', 40);
    const left = chooseNamed(base, 'A', NOW);
    const right = chooseNamed(base, 'B', NOW);
    expect(startsOf(left, NOW).A).toBe(startsOf(right, NOW).B);
    const merged = mergeDocs(left, right);
    expect(sameDoc(merged, mergeDocs(right, left))).toBe(true);
    const settled = settle(merged, WEDNESDAY, NOW, nextStamp());
    expect(startsOf(settled, NOW)).toEqual({ A: NOW, B: at(9, 40) });
    // もう片方が別に置き直しても、同じ結果なので、それ以上は変わらない
    const other = settle(merged, WEDNESDAY, NOW, nextStamp());
    const again = mergeDocs(settled, other);
    expect(settle(again, WEDNESDAY, NOW, nextStamp())).toBe(again);
  });

  test('自動で置いた時刻は、変更として数えない', () => {
    const before = chooseAll(EMPTY_DOC, { A: 30 }, NOW);
    const moved = operate(writeEvent(before, '来客', at(9), at(10)), NOW);
    expect(startsOf(moved, NOW)).toEqual({ A: at(10) });
    const [was, is] = [before, moved].map((doc) => itemNamed(doc, 'A'));
    expect(is?.today).toEqual(was?.today);
    expect(is?.content).toEqual(was?.content);
  });

  test('並べ直したことは、変更として数える', () => {
    const before = chooseAll(EMPTY_DOC, { A: 30 }, NOW);
    const again = placeAgain(before, WEDNESDAY, NOW, nextStamp());
    expect(itemNamed(again, 'A').today?.at).toBeGreaterThan(
      itemNamed(before, 'A').today?.at ?? Infinity,
    );
  });
});

describe('でたらめに作った組み合わせ', () => {
  /** 操作を1つ、でたらめに選んで行う */
  const step = (doc: Doc, random: ReturnType<typeof createRandom>, now: number, day: number) => {
    const name = `n${nextStamp()}`;
    const minutes = random.pick([1, 5, 7, 15, 20, 30, 45, 60, 90, 120, 200]);
    const wishes = doc.items.filter((item) => item.content.start === undefined);
    const change = (current: Doc): Doc => {
      const item = random.pick(current.items);
      switch (random.int(0, 8)) {
        case 0: {
          const start = random.int(at(7), at(22));
          return writeEvent(current, name, start, start + minutes, day);
        }
        case 1:
        case 2:
        case 3:
          return wishes.length
            ? choose(current, random.pick(wishes), day, nextStamp())
            : write(current, name, minutes);
        case 4:
          return item ? unchoose(current, [item], nextStamp()) : current;
        case 5:
          return item
            ? writeContent(current, item, { ...item.content, minutes }, nextStamp())
            : current;
        case 6:
          return random.int(0, 3)
            ? write(current, name, minutes)
            : setDayWindow(
                current,
                random.int(at(6), at(10)),
                random.int(at(15), at(23)),
                nextStamp(),
              );
        case 7:
          return item && random.int(0, 2) === 0
            ? deleteItem(current, item.id, nextStamp())
            : current;
        default:
          return random.int(0, 2)
            ? write(current, name, minutes)
            : placeAgain(current, day, now, nextStamp());
      }
    };
    return operate(doc, now, change, day);
  };

  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

  test('判定、空き、置いた時刻が、いつも食い違わない', () => {
    const seen = new Set<string>();
    for (const seed of seeds) {
      const random = createRandom(seed);
      let doc = EMPTY_DOC;
      let now = at(8) + random.int(0, 120);
      for (let i = 0; i < 40; i++) {
        doc = step(doc, random, now, WEDNESDAY);
        now = Math.min(at(23, 59), now + random.pick([0, 0, 0, 1, 4, 30]));
        const current = plan(doc, now);
        const { tasks, blocks, usable, verdict } = current;
        seen.add(verdict.kind);
        const where = `seed ${seed}, ${i}`;

        // 空きの1分ずつを数えて、比べる
        let minutes = 0;
        for (let time = Math.max(now, usable.start); time < usable.end; time++) {
          if (!blocks.some((block) => block.start <= time && time < block.end)) minutes++;
        }
        expect(total(current), where).toBe(minutes);
        if (verdict.kind === 'fits') {
          const hours = Math.floor(minutes / 60);
          const rest = minutes % 60;
          const text = (hours ? `${hours}時間` : '') + (rest || !hours ? `${rest}分` : '');
          expect(verdict.detail, where).toBe(`空き ${text}`);
          for (const { start, end } of tasks) {
            if (start === null || end === null) throw new Error(`${where}: 入らないものがある`);
            expect(end, where).toBeGreaterThan(now);
            expect(start, where).toBeGreaterThanOrEqual(usable.start);
            expect(end, where).toBeLessThanOrEqual(usable.end);
            const same = blocks.filter((block) => overlaps(block, { start, end }));
            expect(same, where).toHaveLength(1);
          }
        }
        // 時間が過ぎただけでは、何も動かない
        expect(settle(doc, WEDNESDAY, now, nextStamp()), where).toBe(doc);

        // 選ぶ前の「入らない」は、選んだ結果と同じ
        const trial = random.int(1, 300);
        const chosen = chooseAll(doc, { ためし: trial }, now);
        expect(startsOf(chosen, now)['ためし'] === null, where).toBe(trial > current.room);

        // 勧めのとおりに外すと、必ず収まる
        if (verdict.advice.length) {
          const removed = operate(doc, now, (d) =>
            unchoose(
              d,
              verdict.advice.map(({ item }) => item),
              nextStamp(),
            ),
          );
          expect(['fits', 'empty'], where).toContain(plan(removed, now).verdict.kind);
        }
      }
    }
    expect([...seen].sort()).toEqual(['empty', 'fits', 'late', 'outside', 'overlap', 'unfit']);
  });

  test('2つの端末で別々に操作しても、数回合わせれば同じ内容に落ち着く', () => {
    for (const seed of seeds) {
      const random = createRandom(seed);
      let base = EMPTY_DOC;
      for (let i = 0; i < 12; i++) base = step(base, random, NOW, WEDNESDAY);
      let [left, right] = [base, base];
      for (let i = 0; i < 5; i++) {
        left = step(left, random, at(9, 20), WEDNESDAY);
        right = step(right, random, at(9, 25), WEDNESDAY);
      }
      const now = at(9, 30);
      const receive = (mine: Doc, theirs: Doc) =>
        settle(mergeDocs(mine, theirs), WEDNESDAY, now, nextStamp());
      for (let i = 0; i < 2; i++) {
        left = receive(left, right);
        right = receive(right, left);
      }
      expect(sameDoc(left, right), `seed ${seed}`).toBe(true);
      expect(sameDoc(receive(left, right), left), `seed ${seed}`).toBe(true);
    }
  });
});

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
