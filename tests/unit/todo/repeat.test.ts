import { describe, expect, test } from 'vitest';
import { weekdayOf } from '../../../src/todo/days';
import {
  addItem,
  choose,
  type ContentInput,
  type Doc,
  EMPTY_DOC,
  eventsOn,
  isTask,
  itemOn,
  mergeDocs,
  parseDoc,
  sameDoc,
  setDone,
  setLock,
  skipToday,
  tasksOf,
  unchoose,
  writeContent,
} from '../../../src/todo/items';
import { complete, makePlan, settle } from '../../../src/todo/plan';
import {
  at,
  chooseNamed,
  completeNamed,
  createRandom,
  itemNamed,
  lock,
  moveNamed,
  nextStamp,
  operate,
  startsOf,
  WEDNESDAY,
  withExampleEvents,
  writeEvent,
} from '../../helpers/plans';

const NOW = at(9, 10);
const THURSDAY = WEDNESDAY + 1;
const WED = 2;
const THU = 3;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const input = (name: string, repeat?: number[], minutes = 40): ContentInput => ({
  name,
  minutes,
  estimated: false,
  ...(repeat && { repeat }),
});
/** 項目を書く。番号は名前と同じ */
const add = (doc: Doc, content: ContentInput, day = WEDNESDAY, now = NOW) =>
  operate(doc, now, (d) => addItem(d, content, nextStamp(), content.name, day), day);
/** 編集を1回開いて、順に変えて、閉じる */
const edit = (doc: Doc, name: string, changes: ContentInput[], day = WEDNESDAY, now = NOW) => {
  const item = itemOn(itemNamed(doc, name), day);
  return changes.reduce(
    (current, content) =>
      operate(current, now, (d) => writeContent(d, item, content, nextStamp(), day), day),
    doc,
  );
};
const drop = (doc: Doc, name: string, day = WEDNESDAY) =>
  operate(doc, NOW, (d) => unchoose(d, [itemNamed(d, name)], day, nextStamp()), day);
const chosen = (doc: Doc, day = WEDNESDAY) =>
  tasksOf(doc.items, day)
    .sort((a, b) => a.today.chosen.order - b.today.chosen.order)
    .map((item) => item.content.name);
/** 一覧の行の様子 */
const rowOf = (doc: Doc, name: string, day = WEDNESDAY) => {
  const item = itemOn(itemNamed(doc, name), day);
  return item.today?.done ? '完了' : isTask(item) ? '選んだ' : '選んでいない';
};
/** 今日の時間割。始まり、手で決めたか、完了か */
const todayOf = (doc: Doc, day = WEDNESDAY, now = NOW) =>
  makePlan(doc, day, now).tasks.map(({ item, start, isManual }) => [
    item.content.name,
    start,
    isManual,
    item.today.done !== undefined,
  ]);

describe('R2: 書いたときに、今日の曜日なら選ばれる', () => {
  test.each([
    ['毎日', EVERY_DAY],
    ['今日だけ', [WED]],
    ['今日を含む', [0, WED, 4]],
  ])('曜日が%sなら、すぐに選ばれて空きに入る', (_, repeat) => {
    const doc = add(add(EMPTY_DOC, input('読書')), input('洗濯', repeat));
    expect(chosen(doc)).toEqual(['洗濯']);
    expect(startsOf(doc, NOW)).toEqual({ 洗濯: NOW });
  });

  test.each([
    ['違う曜日', [0, THU]],
    ['曜日なし', []],
    ['くり返さない', undefined],
  ])('%sなら、選ばれない', (_, repeat) => {
    expect(chosen(add(EMPTY_DOC, input('洗濯', repeat)))).toEqual([]);
  });

  test('選んだ順は、書いた順。前に選んだものの後に並ぶ', () => {
    let doc = chooseNamed(add(EMPTY_DOC, input('読書')), '読書', NOW);
    doc = add(add(doc, input('洗濯', EVERY_DAY)), input('掃除', [WED]));
    expect(chosen(doc)).toEqual(['読書', '洗濯', '掃除']);
    expect(startsOf(doc, NOW)).toEqual({ 読書: at(9, 10), 洗濯: at(9, 50), 掃除: at(10, 30) });
  });

  test('外しても、くり返しは残り、一覧に残る。もう一度選べる', () => {
    const doc = drop(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), '洗濯');
    expect(chosen(doc)).toEqual([]);
    expect(itemNamed(doc, '洗濯').content.repeat).toEqual(EVERY_DAY);
    expect(chosen(chooseNamed(doc, '洗濯', NOW))).toEqual(['洗濯']);
  });
});

describe('R2: 直したときに、今日の曜日が新しく入れば選ばれ、消えれば外れる', () => {
  test('書いてあるものを毎日にすると選ばれ、並びは変わらない', () => {
    const doc = add(add(EMPTY_DOC, input('洗濯')), input('読書'));
    const daily = edit(doc, '洗濯', [input('洗濯', EVERY_DAY)]);
    expect(chosen(daily)).toEqual(['洗濯']);
    expect(daily.items.map(({ id }) => id)).toEqual(['読書', '洗濯']);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [THU])]))).toEqual([]);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [])]))).toEqual([]);
  });

  test('名前、時間、ほかの曜日を直しても、自分で外したものは選び直さない', () => {
    const dropped = drop(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), '洗濯');
    for (const next of [
      input('洗たく', EVERY_DAY),
      input('洗濯', EVERY_DAY, 60),
      input('洗濯', [WED]),
    ])
      expect(chosen(edit(dropped, '洗濯', [next]))).toEqual([]);
  });

  test('今日の曜日を消すと外れる。くり返しを切っても同じ', () => {
    const doc = add(EMPTY_DOC, input('洗濯', EVERY_DAY));
    for (const repeat of [[0, 1, 3, 4, 5, 6], [], undefined])
      expect(chosen(edit(doc, '洗濯', [input('洗濯', repeat)]))).toEqual([]);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [WED])]))).toEqual(['洗濯']);
  });

  test('自分で選んだものは、曜日を入れても消しても外れない', () => {
    const doc = chooseNamed(add(EMPTY_DOC, input('洗濯')), '洗濯', NOW);
    const daily = edit(doc, '洗濯', [input('洗濯', EVERY_DAY)]);
    expect(chosen(daily)).toEqual(['洗濯']);
    expect(chosen(edit(daily, '洗濯', [input('洗濯')]))).toEqual(['洗濯']);
    // くり返しで選ばれた後に、外して、自分で選び直したもの
    const own = chooseNamed(drop(add(EMPTY_DOC, input('掃除', [WED])), '掃除'), '掃除', NOW);
    expect(chosen(edit(own, '掃除', [input('掃除')]))).toEqual(['掃除']);
  });

  test('くり返しで選ばれて完了したものは、曜日を消しても完了のまま', () => {
    const done = completeNamed(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), '洗濯', NOW);
    const doc = edit(done, '洗濯', [input('洗濯')]);
    expect(todayOf(doc)).toEqual([['洗濯', NOW, false, true]]);
    const undone = operate(doc, NOW, (d) =>
      setDone(d, itemNamed(d, '洗濯'), undefined, nextStamp()),
    );
    expect(chosen(undone)).toEqual(['洗濯']);
  });

  test('くり返しで選ばれて、手で動かしたものも、曜日を消すと外れる', () => {
    const doc = moveNamed(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), '洗濯', at(15), NOW);
    expect(todayOf(doc)).toEqual([['洗濯', at(15), true, false]]);
    expect(chosen(edit(doc, '洗濯', [input('洗濯')]))).toEqual([]);
  });

  test('同じ編集の中で外して入れ直すと、選んだ順、時刻、手で決めた時刻、完了が元に戻る', () => {
    let doc = ['洗濯', '掃除', '料理'].reduce(
      (current, name) => add(current, input(name, EVERY_DAY)),
      withExampleEvents(),
    );
    doc = moveNamed(doc, '掃除', at(16), NOW);
    doc = completeNamed(doc, '料理', NOW);
    const before = todayOf(doc);
    for (const name of ['洗濯', '掃除', '料理']) {
      // 「曜日を選び直す」の後に、水曜と金曜を選ぶ。その途中で名前も直す
      const again = edit(doc, name, [
        input(name, []),
        input(`${name}2`, []),
        input(`${name}2`, [WED]),
        input(name, [WED, 4]),
      ]);
      expect(todayOf(again), name).toEqual(before);
      const switched = edit(doc, name, [input(name), input(name, EVERY_DAY)]);
      expect(todayOf(switched), name).toEqual(before);
    }
  });

  test('自分で外したものは、同じ編集の中で曜日を入れ直しても、外したまま', () => {
    const doc = drop(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), '洗濯');
    expect(chosen(edit(doc, '洗濯', [input('洗濯', []), input('洗濯', [WED])]))).toEqual([]);
  });

  test('別の編集で外して入れ直すと、新しく選んだことになる', () => {
    let doc = add(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), input('掃除', EVERY_DAY));
    doc = moveNamed(doc, '洗濯', at(16), NOW);
    doc = edit(edit(doc, '洗濯', [input('洗濯')]), '洗濯', [input('洗濯', [WED])]);
    expect(todayOf(doc)).toEqual([
      ['掃除', at(9, 10), false, false],
      ['洗濯', at(9, 50), false, false],
    ]);
    // 自分で外した後でも、曜日が新しく入れば選ばれる
    doc = edit(drop(doc, '洗濯'), '洗濯', [input('洗濯', [THU])]);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [WED, THU])]))).toEqual(['掃除', '洗濯']);
  });

  test('編集の前の内容に戻す（元に戻す）と、選ばれたことも、外れたことも戻る', () => {
    const plain = add(add(EMPTY_DOC, input('洗濯')), input('掃除', EVERY_DAY));
    for (const [name, next] of [
      ['洗濯', input('洗濯', EVERY_DAY)],
      ['掃除', input('掃除')],
    ] as const) {
      const item = itemOn(itemNamed(plain, name), WEDNESDAY);
      const undone = operate(edit(plain, name, [next]), NOW, (d) =>
        writeContent(d, item, item.content, nextStamp()),
      );
      expect(todayOf(undone), name).toEqual(todayOf(plain));
    }
  });
});

describe('R2・R3: くり返す予定と、くり返すやりたいことの行き来', () => {
  const lunch = { ...input('昼食', EVERY_DAY), start: at(12) };

  test('くり返す予定の時刻を切ると、今日の曜日なら選ばれる。違う曜日なら選ばれない', () => {
    const doc = add(EMPTY_DOC, lunch);
    const wish = edit(doc, '昼食', [input('昼食', EVERY_DAY)]);
    expect(eventsOn(wish.items, WEDNESDAY)).toEqual([]);
    expect(chosen(wish)).toEqual(['昼食']);
    const other = add(EMPTY_DOC, { ...lunch, repeat: [THU] });
    expect(chosen(edit(other, '昼食', [input('昼食', [THU])]))).toEqual([]);
  });

  test('同じ編集の中で予定に戻すと、今日外したことも、そのまま残る', () => {
    const doc = add(EMPTY_DOC, lunch);
    const skipped = skipToday(doc, itemNamed(doc, '昼食'), WEDNESDAY, nextStamp());
    const back = edit(skipped, '昼食', [input('昼食', EVERY_DAY), lunch]);
    expect(eventsOn(back.items, WEDNESDAY)).toEqual([]);
    expect(eventsOn(back.items, THURSDAY)).toHaveLength(1);
    expect(chosen(back)).toEqual([]);
  });

  test('くり返しで選ばれたものを予定にすると外れ、同じ編集の中で戻すと、元の順に戻る', () => {
    const doc = add(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), input('掃除', EVERY_DAY));
    const event = { ...input('洗濯', EVERY_DAY), start: at(12) };
    expect(chosen(edit(doc, '洗濯', [event]))).toEqual(['掃除']);
    expect(chosen(edit(doc, '洗濯', [event, input('洗濯', EVERY_DAY)]))).toEqual(['洗濯', '掃除']);
    // 予定の間に今日の曜日を消していれば、戻しても選ばれない
    expect(chosen(edit(doc, '洗濯', [event, input('洗濯', [THU])]))).toEqual(['掃除']);
  });

  test('予定にして閉じた後、別の編集で時刻を切ると、今日の曜日なら選ばれる', () => {
    const doc = add(EMPTY_DOC, input('洗濯', EVERY_DAY));
    const event = edit(doc, '洗濯', [{ ...input('洗濯', EVERY_DAY), start: at(12) }]);
    expect(chosen(edit(event, '洗濯', [input('洗濯', EVERY_DAY)]))).toEqual(['洗濯']);
    expect(chosen(edit(event, '洗濯', [input('洗濯')]))).toEqual([]);
  });
});

describe('R2・R8: 日付が変わったとき', () => {
  const settled = (doc: Doc, day: number) => settle(doc, day, NOW, nextStamp());

  test('完了したくり返す項目は、選んでいない普通の行に戻り、また選べる。くり返さないものは完了のまま', () => {
    let doc = [input('洗濯', EVERY_DAY), input('ごみ', [WED]), input('掃除', []), input('電話')]
      .map((content) => [content.name, content] as const)
      .reduce((current, [, content]) => add(current, content), EMPTY_DOC);
    for (const name of ['掃除', '電話']) doc = chooseNamed(doc, name, NOW);
    for (const name of ['洗濯', 'ごみ', '掃除', '電話']) doc = completeNamed(doc, name, NOW);
    expect(['洗濯', 'ごみ', '掃除', '電話'].map((name) => rowOf(doc, name))).toEqual(
      Array(4).fill('完了'),
    );
    const next = settled(doc, THURSDAY);
    const rows = ['洗濯', 'ごみ', '掃除', '電話'].map((name) => rowOf(next, name, THURSDAY));
    expect(rows).toEqual(['選んでいない', '選んでいない', '選んでいない', '完了']);
    expect(chosen(next, THURSDAY)).toEqual([]);
    expect(chosen(chooseNamed(next, '洗濯', NOW, THURSDAY), THURSDAY)).toEqual(['洗濯']);
  });

  test('日付が変わっただけでは選ばれない。未完了のものは、選ばれたまま', () => {
    let doc = add(EMPTY_DOC, input('ごみ', [THU]));
    doc = add(doc, input('洗濯', [WED]));
    expect(chosen(settled(doc, THURSDAY), THURSDAY)).toEqual(['洗濯']);
  });

  test('次の日に、前の日の曜日を消しても外れず、その日の曜日を消すと外れる', () => {
    const doc = settled(add(EMPTY_DOC, input('洗濯', [WED, THU])), THURSDAY);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [THU])], THURSDAY), THURSDAY)).toEqual(['洗濯']);
    expect(chosen(edit(doc, '洗濯', [input('洗濯', [WED])], THURSDAY), THURSDAY)).toEqual([]);
  });

  test('前の日に完了したものは、くり返しを切っても、完了に戻らない', () => {
    for (const repeat of [EVERY_DAY, [WED], []]) {
      let doc = add(EMPTY_DOC, input('洗濯', repeat));
      if (!repeat.length) doc = chooseNamed(doc, '洗濯', NOW);
      doc = settled(completeNamed(doc, '洗濯', NOW), THURSDAY);
      const off = edit(doc, '洗濯', [input('洗濯')], THURSDAY);
      expect(rowOf(off, '洗濯', THURSDAY), `${repeat}`).toBe('選んでいない');
      // 切って入れ直しても、曜日が新しく入ったことにはならない
      const again = edit(doc, '洗濯', [input('洗濯'), input('洗濯', repeat)], THURSDAY);
      expect(rowOf(again, '洗濯', THURSDAY), `${repeat}`).toBe('選んでいない');
    }
  });

  test('前の日に完了したものに、今日の曜日を足すと、また選ばれる', () => {
    let doc = completeNamed(add(EMPTY_DOC, input('洗濯', [WED])), '洗濯', NOW);
    doc = edit(settled(doc, THURSDAY), '洗濯', [input('洗濯', [WED, THU])], THURSDAY);
    expect(todayOf(doc, THURSDAY)).toEqual([['洗濯', NOW, false, false]]);
  });
});

describe('R14: 確定した後', () => {
  const locked = () => {
    let doc = withExampleEvents();
    for (const name of ['読書', '電話']) doc = chooseNamed(add(doc, input(name)), name, NOW);
    doc = add(doc, input('洗濯', EVERY_DAY));
    return lock(doc, NOW);
  };

  test('くり返しで選ばれたものは、残りの空きに入り、ほかは動かない', () => {
    const doc = locked();
    const before = startsOf(doc, NOW);
    expect(startsOf(add(doc, input('掃除', EVERY_DAY)), NOW)).toEqual({
      ...before,
      掃除: at(13, 40),
    });
    const added = add(doc, input('片づけ'));
    expect(startsOf(edit(added, '片づけ', [input('片づけ', [WED])]), NOW)).toEqual({
      ...before,
      片づけ: at(13, 40),
    });
  });

  test('外れても、入れ直しても、ほかの時刻は動かない', () => {
    const doc = locked();
    const { 読書, 電話, ...rest } = startsOf(doc, NOW);
    expect(startsOf(edit(doc, '洗濯', [input('洗濯')]), NOW)).toEqual({ 読書, 電話 });
    const again = edit(doc, '洗濯', [input('洗濯'), input('洗濯', EVERY_DAY)]);
    expect(startsOf(again, NOW)).toEqual({ 読書, 電話, ...rest });
  });
});

describe('R9・R13: 2つのタブで別々に変えたとき', () => {
  /** 離れたまま、片方が先（または後）に変える */
  const apart = (base: Doc, first: (doc: Doc) => Doc, second: (doc: Doc) => Doc) => {
    const [a, b] = [first(base), second(base)];
    const merged = mergeDocs(a, b);
    expect(sameDoc(merged, mergeDocs(b, a))).toBe(true);
    const [one, other] = [merged, mergeDocs(b, a)].map((d) => settle(d, WEDNESDAY, NOW, 1e6));
    expect(sameDoc(one as Doc, other as Doc)).toBe(true);
    return one as Doc;
  };
  const base = add(add(EMPTY_DOC, input('洗濯', EVERY_DAY)), input('読書'));
  const off = (doc: Doc) => edit(doc, '洗濯', [input('洗濯')]);
  const toDaily = (doc: Doc) => edit(doc, '読書', [input('読書', EVERY_DAY)]);
  const finish = (name: string) => (doc: Doc) => completeNamed(doc, name, NOW);

  test('曜日を消すのと完了は、どちらが先でも、両方が残る', () => {
    for (const doc of [apart(base, off, finish('洗濯')), apart(base, finish('洗濯'), off)]) {
      expect(itemNamed(doc, '洗濯').content.repeat).toBeUndefined();
      expect(rowOf(doc, '洗濯')).toBe('完了');
    }
  });

  test('自分で選んだものの、曜日を変えるのと完了も、両方が残る', () => {
    const own = chooseNamed(base, '読書', NOW);
    for (const doc of [apart(own, toDaily, finish('読書')), apart(own, finish('読書'), toDaily)]) {
      expect(itemNamed(doc, '読書').content.repeat).toEqual(EVERY_DAY);
      expect(rowOf(doc, '読書')).toBe('完了');
    }
  });

  test('曜日を入れるのと名前は、後の「書いた内容」に合わせて、選ばれるかも決まる', () => {
    const rename = (doc: Doc) => edit(doc, '読書', [input('本を読む')]);
    const renamedLast = apart(base, toDaily, rename);
    expect(itemNamed(renamedLast, '本を読む').content.repeat).toBeUndefined();
    expect(chosen(renamedLast)).toEqual(['洗濯']);
    expect(chosen(apart(base, rename, toDaily))).toEqual(['洗濯', '読書']);
    const renameDaily = (doc: Doc) => edit(doc, '洗濯', [input('洗たく', EVERY_DAY)]);
    expect(chosen(apart(base, off, renameDaily))).toEqual(['洗たく']);
    expect(chosen(apart(base, renameDaily, off))).toEqual([]);
  });

  test('くり返す予定の曜日や名前を直すのと、今日だけ外すのは、どちらが先でも、両方が残る', () => {
    const lunch = { ...input('昼食', EVERY_DAY), start: at(12) };
    const daily = add(EMPTY_DOC, lunch);
    const skip = (doc: Doc) =>
      operate(doc, NOW, (d) => skipToday(d, itemNamed(d, '昼食'), WEDNESDAY, nextStamp()));
    const change = (doc: Doc) => edit(doc, '昼食', [{ ...lunch, name: 'お昼', repeat: [WED] }]);
    for (const doc of [apart(daily, skip, change), apart(daily, change, skip)]) {
      expect(itemNamed(doc, 'お昼').content.repeat).toEqual([WED]);
      expect(eventsOn(doc.items, WEDNESDAY)).toEqual([]);
    }
  });

  test('曜日を入れた後に、もう片方が選んで外していたら、外したまま。先に外していたら、選ばれる', () => {
    const pickAndDrop = (doc: Doc) => drop(chooseNamed(doc, '読書', NOW), '読書');
    expect(chosen(apart(base, toDaily, pickAndDrop))).toEqual(['洗濯']);
    expect(chosen(apart(base, pickAndDrop, toDaily))).toEqual(['洗濯', '読書']);
  });
});

describe('R9: 前の版の内容と、壊れた内容', () => {
  const stored = (content: object, today?: object) =>
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 'a',
          createdAt: 1,
          content: { at: 1, name: '洗濯 毎日', minutes: 30, estimated: true, ...content },
          today,
        },
      ],
      deleted: {},
    });
  const pickedByHand = { at: 2, placedAt: 2, chosen: { day: WEDNESDAY, order: 2 } };

  test('T4 までの内容は、名前も、選んだことも、そのまま読める。曜日を消しても外れない', () => {
    const doc = parseDoc(stored({}, pickedByHand)) as Doc;
    expect(chosen(doc)).toEqual(['洗濯 毎日']);
    const daily = edit(doc, '洗濯 毎日', [input('洗濯 毎日', EVERY_DAY)]);
    expect(chosen(edit(daily, '洗濯 毎日', [input('洗濯 毎日')]))).toEqual(['洗濯 毎日']);
  });

  test('くり返しで選ばれたことが、保存して読み直しても残る', () => {
    const doc = add(EMPTY_DOC, input('洗濯', [WED]));
    const read = parseDoc(JSON.stringify(doc)) as Doc;
    expect(sameDoc(read, doc)).toBe(true);
    expect(chosen(edit(read, '洗濯', [input('洗濯')]))).toEqual([]);
  });

  test.each([
    ['くり返しの変更の日が文字', stored({ byRepeat: { at: 1, day: '水' } })],
    ['くり返しの変更に時刻がない', stored({ byRepeat: { day: 1 } })],
    ['選んだ順がない', stored({ byRepeat: { at: 1, day: 1, chosen: { day: 1 } } })],
    [
      'くり返しで選ばれた印が文字',
      stored({}, { ...pickedByHand, chosen: { day: 1, order: 1, auto: 'x' } }),
    ],
  ])('%sなら、読めない内容として扱う', (_, text) => {
    expect(parseDoc(text)).toBeNull();
  });
});

/** 仕様の文だけから、画面と別に書いた、1つの項目の動き */
interface Model {
  repeat: number[] | undefined;
  state: '選んでいない' | '選んだ' | '完了';
  auto: boolean;
}

const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
const names = ['a', 'b', 'c', 'd'];

test('R2・R9: 完了の後に、別のタブの曜日の変更が届いていても、次の日に選ばれたものにならない', () => {
  const base = add(EMPTY_DOC, input('洗濯'));
  const done = completeNamed(chooseNamed(base, '洗濯', NOW), '洗濯', NOW);
  const merged = mergeDocs(done, edit(base, '洗濯', [input('洗濯', EVERY_DAY)]));
  const next = settle(merged, THURSDAY, NOW, nextStamp());
  const view = itemOn(itemNamed(next, '洗濯'), THURSDAY);
  expect(isTask(view)).toBe(false);
  expect(tasksOf([view], THURSDAY)).toEqual([]);
});

describe('でたらめな操作でも、決まりのとおりになる', () => {
  const repeats = [undefined, [], EVERY_DAY, [WED], [THU], [WED, THU, 4], [0, 1]];

  test('R2・R14: 選ばれる、外れる、完了、次の日が、仕様の文と同じ。確定中は、ほかの時刻が動かない', () => {
    const seen = new Map<string, number>();
    const count = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
    for (const seed of seeds) {
      const random = createRandom(seed);
      let day = WEDNESDAY - 2;
      let doc = writeEvent(EMPTY_DOC, '昼食', at(12), at(13), day);
      const models = new Map<string, Model>();
      const follow = (model: Model, next: number[] | undefined) => {
        const today = weekdayOf(day);
        const [had, has] = [model.repeat, next].map((days) => days?.includes(today) ?? false);
        model.repeat = next;
        if (!had && has && model.state === '選んでいない') {
          Object.assign(model, { state: '選んだ', auto: true });
          count('入った');
        }
        if (had && !has && model.state === '選んだ' && model.auto) {
          Object.assign(model, { state: '選んでいない', auto: false });
          count('外れた');
        }
      };
      for (const name of names) {
        const repeat = random.pick(repeats);
        doc = add(doc, input(name, repeat, random.int(1, 40) * 5), day);
        const model: Model = { repeat: undefined, state: '選んでいない', auto: false };
        follow(model, repeat);
        models.set(name, model);
      }
      for (let i = 0; i < 60; i++) {
        const name = random.pick(names);
        const model = models.get(name) as Model;
        const item = itemOn(itemNamed(doc, name), day);
        const before = startsOf(doc, NOW, day);
        const isLocked = doc.lock?.day === day;
        const what = random.pick([
          '曜日',
          '曜日',
          '行き来',
          '名前',
          '選ぶ',
          '完了',
          '確定',
          '次の日',
        ]);
        const where = `seed ${seed}, ${i}, ${what} ${name}`;
        const { minutes } = item.content;
        if (what === '曜日') {
          const next = random.pick(repeats);
          doc = edit(doc, name, [input(name, next, minutes)], day);
          follow(model, next);
        } else if (what === '行き来') {
          // 途中で何に変えても、最後の曜日だけで決まる
          const steps = [1, 2, 3].map(() => {
            const step = input(name, random.pick(repeats), minutes);
            return random.int(0, 1) ? step : { ...step, start: at(20), date: day };
          });
          const next = random.pick(repeats);
          doc = edit(doc, name, [...steps, input(name, next, minutes)], day);
          follow(model, next);
        } else if (what === '名前') {
          doc = edit(doc, name, [{ ...input(name, model.repeat), minutes }], day);
        } else if (what === '選ぶ') {
          if (model.state === '選んでいない') {
            doc = chooseNamed(doc, name, NOW, day);
            Object.assign(model, { state: '選んだ', auto: false });
          } else if (model.state === '選んだ') {
            doc = drop(doc, name, day);
            Object.assign(model, { state: '選んでいない', auto: false });
          }
        } else if (what === '完了' && isTask(item)) {
          const isDone = model.state === '完了';
          // 前の日に完了した、くり返さないものは、もう時間割にない
          if (isDone && item.today.done?.day !== day) continue;
          doc = operate(
            doc,
            NOW,
            (d) =>
              isDone
                ? setDone(d, item, undefined, nextStamp())
                : complete(d, item, day, NOW, nextStamp()),
            day,
          );
          model.state = isDone ? '選んだ' : '完了';
        } else if (what === '確定') {
          doc = operate(doc, NOW, (d) => setLock(d, isLocked ? undefined : day, nextStamp()), day);
        } else if (what === '次の日') {
          day++;
          doc = settle(doc, day, NOW, nextStamp());
          for (const other of models.values()) {
            if (other.state === '完了' && other.repeat) {
              Object.assign(other, { state: '選んでいない', auto: false });
              count('完了から戻った');
            }
          }
          continue;
        }
        // 前の日に完了した、くり返さないものに、くり返しを付けたとき
        if (model.state === '完了' && item.today?.done && item.today.done.day < day) {
          if (model.repeat) {
            const isToday = model.repeat.includes(weekdayOf(day));
            Object.assign(model, { state: isToday ? '選んだ' : '選んでいない', auto: isToday });
          }
        }
        for (const [name, { state }] of models) expect(rowOf(doc, name, day), where).toBe(state);
        expect(sameDoc(settle(doc, day, NOW, nextStamp()), doc), where).toBe(true);
        if (!isLocked || what === '確定') continue;
        const after = startsOf(doc, NOW, day);
        for (const [other, start] of Object.entries(before)) {
          if (other === name || start === null) continue;
          expect(after[other], `${where} で ${other}`).toBe(start);
          count('動かなかった');
        }
      }
    }
    for (const what of ['入った', '外れた', '完了から戻った', '動かなかった'])
      expect(seen.get(what), what).toBeGreaterThan(100);
  });

  test('R9: 2つのタブで、離れたまま何を変えても、どちらから合わせても同じ結果になる', () => {
    let checked = 0;
    for (const seed of seeds) {
      const random = createRandom(seed + 500);
      let base = names.reduce(
        (doc, name) => add(doc, input(name, random.pick(repeats))),
        withExampleEvents(),
      );
      for (let round = 0; round < 6; round++) {
        const day = WEDNESDAY + Math.floor(round / 2);
        base = settle(base, day, NOW, nextStamp());
        const change = (doc: Doc): Doc => {
          const name = random.pick(names);
          const item = itemOn(itemNamed(doc, name), day);
          switch (random.int(0, 4)) {
            case 0:
            case 1:
              return edit(doc, name, [input(name, random.pick(repeats))], day);
            case 2:
              return isTask(item) ? drop(doc, name, day) : chooseNamed(doc, name, NOW, day);
            case 3:
              return isTask(item)
                ? operate(doc, NOW, (d) => complete(d, item, day, NOW, nextStamp()), day)
                : doc;
            default:
              return operate(doc, NOW, (d) => setLock(d, day, nextStamp()), day);
          }
        };
        let [a, b] = [base, base];
        for (let i = 0; i < 5; i++)
          if (random.int(0, 1)) a = change(a);
          else b = change(b);
        const where = `seed ${seed}, ${round}`;
        const [one, other] = [mergeDocs(a, b), mergeDocs(b, a)];
        expect(sameDoc(one, other), where).toBe(true);
        expect(sameDoc(mergeDocs(one, a), one), where).toBe(true);
        // 日付に合わせた項目を、もう一度合わせても変わらない
        for (const on of [day, day + 1]) {
          const views = one.items.map((item) => itemOn(item, on));
          for (const view of views) expect(itemOn(view, on), where).toEqual(view);
        }
        expect(todayOf(settle(one, day, NOW, 1e7), day), where).toEqual(
          todayOf(settle(other, day, NOW, 2e7), day),
        );
        // くり返さないものを、くり返しで選ばれたままにしない
        for (const { today, content } of tasksOf(one.items, day)) {
          if (!today.chosen.auto || today.done || today.chosen.day !== day) continue;
          if (today.at <= content.at) expect(content.repeat, where).toContain(weekdayOf(day));
          checked++;
        }
        base = settle(one, day, NOW, nextStamp());
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});

test('今日の分を書き換える操作は、くり返しで選ばれたものにも、同じように効く', () => {
  const doc = add(EMPTY_DOC, input('洗濯', EVERY_DAY));
  const again = choose(doc, itemNamed(doc, '洗濯'), WEDNESDAY, nextStamp());
  expect(tasksOf(again.items, WEDNESDAY)[0]?.today.chosen.auto).toBeUndefined();
});
