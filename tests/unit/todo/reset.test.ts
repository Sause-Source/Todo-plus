import { describe, expect, test } from 'vitest';
import { weekdayOf } from '../../../src/todo/days';
import {
  addItem,
  bringBack,
  choose,
  type ContentInput,
  deleteItem,
  type Doc,
  EMPTY_DOC,
  eventsOn,
  isEvent,
  isLockedOn,
  isTask,
  itemOn,
  mergeDocs,
  parseDoc,
  sameDoc,
  setDone,
  setLock,
  setStart,
  skipToday,
  tasksOf,
  unchoose,
  writeContent,
} from '../../../src/todo/items';
import {
  arrange,
  complete,
  makePlan,
  moveToFree,
  placeAgain,
  restoreSlots,
  settle,
} from '../../../src/todo/plan';
import {
  canReset,
  isNewDay,
  repeatCount,
  resetDay,
  startDay,
  undoReset,
} from '../../../src/todo/reset';
import { at, createRandom, itemNamed, nextStamp, WEDNESDAY } from '../../helpers/plans';

const NOW = at(9, 10);
const THURSDAY = WEDNESDAY + 1;
const FRIDAY = WEDNESDAY + 2;
const WED = 2;
const THU = 3;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const input = (name: string, extra: Partial<ContentInput> = {}): ContentInput => ({
  name,
  minutes: 40,
  estimated: false,
  ...extra,
});
/** その日に開く。日付が変わったときも同じ */
const open = (doc: Doc, day: number, now = NOW) =>
  doc.items.length ? settle(startDay(doc, day, nextStamp()), day, now, nextStamp()) : doc;
/** 画面の操作と同じように変える */
const act = (doc: Doc, day: number, change: (doc: Doc) => Doc, now = NOW) =>
  arrange(change(startDay(doc, day, nextStamp())), day, now, nextStamp());

/** 項目を書く。番号は名前と同じ */
const add = (doc: Doc, day: number, ...contents: ContentInput[]) =>
  contents.reduce(
    (current, content) =>
      act(current, day, (d) => addItem(d, content, nextStamp(), content.name, day)),
    doc,
  );
const viewOf = (doc: Doc, name: string, day: number) => itemOn(itemNamed(doc, name), day);
const pick = (doc: Doc, day: number, ...names: string[]) =>
  names.reduce(
    (current, name) => act(current, day, (d) => choose(d, itemNamed(d, name), day, nextStamp())),
    doc,
  );
const drop = (doc: Doc, day: number, name: string) =>
  act(doc, day, (d) => unchoose(d, [itemNamed(d, name)], day, nextStamp()));
const finish = (doc: Doc, day: number, name: string) =>
  act(doc, day, (d) => complete(d, viewOf(d, name, day), day, NOW, nextStamp()));
const move = (doc: Doc, day: number, name: string, start: number) =>
  act(doc, day, (d) => setStart(d, itemNamed(d, name), day, start, nextStamp()));
const skip = (doc: Doc, day: number, name: string) =>
  act(doc, day, (d) => skipToday(d, itemNamed(d, name), day, nextStamp()));
const edit = (doc: Doc, day: number, name: string, extra: Partial<ContentInput>) =>
  act(doc, day, (d) => {
    const item = viewOf(d, name, day);
    const { minutes, estimated, repeat, start, date } = item.content;
    const before = { name, minutes, estimated, repeat, start, date };
    return writeContent(d, item, { ...before, ...extra }, nextStamp(), day);
  });
const reset = (doc: Doc, day: number, now = NOW) =>
  act(doc, day, (d) => resetDay(d, day, nextStamp()), now);
/** 画面の「元に戻す」と同じ */
const undo = (doc: Doc, day: number, before: Doc, result: Doc, now = NOW) =>
  act(
    doc,
    day,
    (d) => restoreSlots(undoReset(d, before, result), before, result, nextStamp()),
    now,
  );

const names = (doc: Doc) => doc.items.map((item) => item.content.name);
const chosen = (doc: Doc, day: number) =>
  tasksOf(doc.items, day)
    .sort((a, b) => a.today.chosen.order - b.today.chosen.order)
    .map((item) => item.content.name);
const rowOf = (doc: Doc, name: string, day: number) => {
  const view = viewOf(doc, name, day);
  return view.today?.done ? '完了' : isTask(view) ? '選んだ' : '選んでいない';
};
const eventNames = (doc: Doc, day: number) =>
  eventsOn(doc.items, day).map((event) => event.content.name);
/** 画面に出るものすべて。変えた時刻は含まない */
const seen = (doc: Doc, day: number, now = NOW) => ({
  rows: doc.items.map((item) => {
    const { name, minutes, repeat, start, date } = item.content;
    return [item.id, name, minutes, repeat, start, date, isEvent(item) || rowOf(doc, name, day)];
  }),
  tasks: makePlan(doc, day, now).tasks.map(({ item, start, isManual, state }) => [
    item.id,
    start,
    isManual,
    state,
    item.today.chosen.auto ?? false,
  ]),
  events: eventNames(doc, day),
  isLocked: isLockedOn(doc, day),
  isNew: isNewDay(doc, day),
  canReset: canReset(doc, day),
  count: repeatCount(doc, day),
});

/** 水曜に、くり返すものと、くり返さないものを選んだ日 */
const wednesday = () => {
  let doc = add(
    EMPTY_DOC,
    WEDNESDAY,
    input('洗濯', { repeat: [WED, THU] }),
    input('ごみ', { repeat: [THU] }),
    input('掃除', { repeat: [WED] }),
    input('買い物', { repeat: [] }),
    input('読書'),
    input('電話'),
    input('手紙'),
  );
  doc = pick(doc, WEDNESDAY, '買い物', '読書', '電話');
  return finish(finish(doc, WEDNESDAY, '電話'), WEDNESDAY, '掃除');
};

describe('R8: 新しい日の案内', () => {
  test('初めて使う日は出さない。毎日の項目を書いて選んでも、開き直しても出さない', () => {
    let doc = open(EMPTY_DOC, WEDNESDAY);
    doc = pick(
      add(doc, WEDNESDAY, input('洗濯', { repeat: EVERY_DAY }), input('読書')),
      WEDNESDAY,
      '読書',
    );
    expect(isNewDay(doc, WEDNESDAY)).toBe(false);
    expect(isNewDay(open(doc, WEDNESDAY), WEDNESDAY)).toBe(false);
    expect(canReset(doc, WEDNESDAY)).toBe(true);
  });

  test.each([
    ['選んだもの', (d: Doc) => pick(d, WEDNESDAY, '読書')],
    ['完了したもの', (d: Doc) => finish(pick(d, WEDNESDAY, '読書'), WEDNESDAY, '読書')],
    [
      '過ぎた「今日だけ」の予定',
      (d: Doc) => add(d, WEDNESDAY, input('歯医者', { start: at(15), date: WEDNESDAY })),
    ],
    ['今日の曜日のくり返し', (d: Doc) => add(d, WEDNESDAY, input('ごみ', { repeat: [THU] }))],
  ])('%sがあれば、次の日に出す', (_, change) => {
    const doc = open(change(add(EMPTY_DOC, WEDNESDAY, input('読書'))), THURSDAY);
    expect(isNewDay(doc, THURSDAY)).toBe(true);
    expect(canReset(doc, THURSDAY)).toBe(true);
  });

  test('どれもなければ出さない。くり返すものの完了、違う曜日、くり返す予定だけでは出さない', () => {
    let doc = add(
      EMPTY_DOC,
      WEDNESDAY,
      input('読書'),
      input('掃除', { repeat: [WED] }),
      input('買い物', { repeat: [] }),
      input('昼食', { repeat: EVERY_DAY, start: at(12) }),
    );
    doc = open(finish(doc, WEDNESDAY, '掃除'), THURSDAY);
    expect(isNewDay(doc, THURSDAY)).toBe(false);
    expect(canReset(doc, THURSDAY)).toBe(false);
    // その日のうちに毎日の項目を書いても、選んでも、出さない
    doc = pick(add(doc, THURSDAY, input('洗濯', { repeat: EVERY_DAY })), THURSDAY, '読書');
    expect(isNewDay(open(doc, THURSDAY), THURSDAY)).toBe(false);
  });

  test('残っているものを手で全部片付けても、開き直しても、リセットするまで出したまま。次の日は決め直す', () => {
    let doc = open(pick(add(EMPTY_DOC, WEDNESDAY, input('読書')), WEDNESDAY, '読書'), THURSDAY);
    doc = drop(doc, THURSDAY, '読書');
    expect(isNewDay(doc, THURSDAY)).toBe(true);
    const reopened = open(parseDoc(JSON.stringify(doc)) as Doc, THURSDAY);
    expect(isNewDay(reopened, THURSDAY)).toBe(true);
    expect(isNewDay(open(reopened, FRIDAY), FRIDAY)).toBe(false);
    expect(isNewDay(reset(doc, THURSDAY), THURSDAY)).toBe(false);
    expect(isNewDay(open(reset(doc, THURSDAY), THURSDAY), THURSDAY)).toBe(false);
  });

  test('T5 までの内容も、次の日に開けば案内が出る。内容は変わらない', () => {
    const old: Doc = { ...wednesday(), opened: undefined };
    const doc = open(parseDoc(JSON.stringify(old)) as Doc, THURSDAY);
    expect(isNewDay(doc, THURSDAY)).toBe(true);
    expect(names(doc)).toEqual(names(old));
  });
});

describe('R8・R2: 新しい日の最初のリセット', () => {
  test('前の日の分が片付き、その曜日のくり返す項目が、一覧の上から選ばれる', () => {
    const before = open(wednesday(), THURSDAY);
    expect(repeatCount(before, THURSDAY)).toBe(2);
    const doc = reset(before, THURSDAY);
    expect(names(doc)).toEqual(['手紙', '読書', '買い物', '掃除', 'ごみ', '洗濯']);
    expect(chosen(doc, THURSDAY)).toEqual(['ごみ', '洗濯']);
    expect(makePlan(doc, THURSDAY, NOW).tasks.map(({ start }) => start)).toEqual([NOW, NOW + 40]);
    expect(tasksOf(doc.items, THURSDAY).every(({ today }) => today.chosen.auto)).toBe(true);
    expect(repeatCount(doc, THURSDAY)).toBe(2);
    // くり返しの設定は残る。曜日を消せば外れる（くり返しで選ばれた扱い）
    expect(itemNamed(doc, '買い物').content.repeat).toEqual([]);
    expect(chosen(edit(doc, THURSDAY, '洗濯', { repeat: [WED] }), THURSDAY)).toEqual(['ごみ']);
  });

  test('日付が変わった後に選んだ2件は残る。同じ日の2回目は、くり返す項目だけになる', () => {
    let doc = pick(open(wednesday(), THURSDAY), THURSDAY, '手紙', '買い物');
    // 前の日から選んだままのものを、選び直す
    doc = pick(drop(doc, THURSDAY, '読書'), THURSDAY, '読書');
    doc = reset(finish(doc, THURSDAY, '手紙'), THURSDAY);
    expect(chosen(doc, THURSDAY)).toEqual(['手紙', '買い物', '読書', 'ごみ', '洗濯']);
    expect(rowOf(doc, '手紙', THURSDAY)).toBe('完了');
    const again = reset(doc, THURSDAY);
    expect(chosen(again, THURSDAY)).toEqual(['ごみ', '洗濯']);
    expect(names(again)).not.toContain('手紙');
  });

  test('日付が変わった後に外したものは、選び直さない。2回目では選び直す', () => {
    const start = open(wednesday(), THURSDAY);
    const doc = drop(drop(start, THURSDAY, '洗濯'), THURSDAY, '読書');
    expect(repeatCount(doc, THURSDAY)).toBe(1);
    const once = reset(doc, THURSDAY);
    expect(chosen(once, THURSDAY)).toEqual(['ごみ']);
    expect(repeatCount(once, THURSDAY)).toBe(2);
    expect(chosen(reset(once, THURSDAY), THURSDAY)).toEqual(['ごみ', '洗濯']);
  });

  test('前の日に外したものは、選び直す', () => {
    const doc = open(drop(wednesday(), WEDNESDAY, '洗濯'), THURSDAY);
    expect(chosen(reset(doc, THURSDAY), THURSDAY)).toEqual(['ごみ', '洗濯']);
  });

  test('日付が変わった後に時刻を決めたものは残る。並べ直しただけのものは残らない', () => {
    let doc = open(pick(wednesday(), WEDNESDAY, '手紙'), THURSDAY);
    doc = move(doc, THURSDAY, '読書', at(16));
    doc = act(doc, THURSDAY, (d) => placeAgain(d, THURSDAY, at(9, 30), nextStamp()), at(9, 30));
    doc = reset(doc, THURSDAY);
    expect(chosen(doc, THURSDAY)).toEqual(['読書', 'ごみ', '洗濯']);
    expect(makePlan(doc, THURSDAY, NOW).tasks[0]).toMatchObject({ start: at(16), isManual: true });
  });

  test('日付が変わった後に完了にした、くり返すものは残り、くり返さないものは消える', () => {
    let doc = finish(open(wednesday(), THURSDAY), THURSDAY, '洗濯');
    doc = finish(finish(doc, THURSDAY, '買い物'), THURSDAY, '読書');
    expect(repeatCount(doc, THURSDAY)).toBe(2);
    doc = reset(doc, THURSDAY);
    expect(['洗濯', '買い物'].map((name) => rowOf(doc, name, THURSDAY))).toEqual(['完了', '完了']);
    expect(names(doc)).not.toContain('読書');
    // 残ったものは、完了を取り消しても、選んだまま
    const undone = act(doc, THURSDAY, (d) =>
      setDone(d, viewOf(d, '買い物', THURSDAY), undefined, nextStamp()),
    );
    expect(rowOf(open(undone, THURSDAY), '買い物', THURSDAY)).toBe('選んだ');
    expect(rowOf(reset(doc, THURSDAY), '洗濯', THURSDAY)).toBe('選んだ');
  });

  test('予定: 過ぎた「今日だけ」は消え、くり返しと今日の分は残る。外した予定は、最初は外したまま、2回目に戻る', () => {
    let doc = add(
      EMPTY_DOC,
      WEDNESDAY,
      input('歯医者', { start: at(15), date: WEDNESDAY }),
      input('昼食', { start: at(12), repeat: EVERY_DAY }),
      input('会議', { start: at(10), repeat: [WED] }),
    );
    doc = add(open(doc, THURSDAY), THURSDAY, input('来客', { start: at(14), date: THURSDAY }));
    doc = skip(skip(doc, THURSDAY, '昼食'), THURSDAY, '来客');
    const once = reset(doc, THURSDAY);
    expect(names(once)).toEqual(['来客', '会議', '昼食']);
    expect(eventNames(once, THURSDAY)).toEqual([]);
    expect(eventNames(reset(once, THURSDAY), THURSDAY).sort()).toEqual(['昼食', '来客']);
  });

  test('R14: 確定は解除される。使える時間は変わらない', () => {
    let doc = open(wednesday(), THURSDAY);
    doc = act(doc, THURSDAY, (d) => setLock(d, THURSDAY, nextStamp()));
    expect(isLockedOn(reset(doc, THURSDAY), THURSDAY)).toBe(false);
    doc = act(reset(doc, THURSDAY), THURSDAY, (d) => setLock(d, THURSDAY, nextStamp()));
    expect(isLockedOn(reset(doc, THURSDAY), THURSDAY)).toBe(false);
  });

  test('外したものを予定に変えても、時間割から消えない', () => {
    const doc = drop(open(wednesday(), THURSDAY), THURSDAY, '洗濯');
    expect(eventNames(edit(doc, THURSDAY, '洗濯', { start: at(12) }), THURSDAY)).toEqual(['洗濯']);
  });
});

describe('R8: 案内が出ない日のリセット', () => {
  test('初めて使う日も、片付けるもののない新しい日も、今日選んだものが全部片付く', () => {
    const written = add(EMPTY_DOC, WEDNESDAY, input('読書'), input('電話'));
    for (const [doc, day] of [
      [written, WEDNESDAY],
      [open(written, THURSDAY), THURSDAY],
    ] as const) {
      const done = finish(pick(doc, day, '読書', '電話'), day, '電話');
      const result = reset(done, day);
      expect(chosen(result, day)).toEqual([]);
      expect(names(result)).toEqual(['読書']);
      expect(canReset(result, day)).toBe(false);
    }
  });
});

describe('R8: 元に戻す', () => {
  const busy = () => {
    let doc = add(
      wednesday(),
      WEDNESDAY,
      input('歯医者', { start: at(15), date: WEDNESDAY }),
      input('昼食', { start: at(12), repeat: EVERY_DAY }),
    );
    doc = pick(open(doc, THURSDAY), THURSDAY, '手紙');
    doc = move(doc, THURSDAY, '買い物', at(16));
    return drop(skip(doc, THURSDAY, '昼食'), THURSDAY, 'ごみ');
  };

  test('最初のリセットも、2回目も、押す前と同じ内容に戻る。案内も戻る', () => {
    let doc = act(busy(), THURSDAY, (d) => setLock(d, THURSDAY, nextStamp()));
    for (let i = 0; i < 3; i++) {
      const result = reset(doc, THURSDAY);
      const back = undo(result, THURSDAY, doc, result);
      expect(seen(back, THURSDAY), `${i + 1}回目`).toEqual(seen(doc, THURSDAY));
      // 戻した後に、もう一度リセットしても、結果は同じ
      expect(seen(reset(back, THURSDAY), THURSDAY)).toEqual(seen(result, THURSDAY));
      doc = finish(result, THURSDAY, i === 1 ? '洗濯' : 'ごみ');
      if (i === 0) doc = pick(drop(doc, THURSDAY, '洗濯'), THURSDAY, '洗濯');
    }
  });

  test('その間に別のタブで変えたもの、消したもの、確定は、そのまま残る', () => {
    const before = busy();
    const result = reset(before, THURSDAY);
    let other = finish(result, THURSDAY, '洗濯');
    other = act(other, THURSDAY, (d) => deleteItem(d, '読書', nextStamp()));
    other = act(other, THURSDAY, (d) => setLock(d, THURSDAY, nextStamp()));
    other = edit(add(other, THURSDAY, input('新しい')), THURSDAY, '買い物', { minutes: 50 });
    const back = undo(other, THURSDAY, before, result);
    expect(rowOf(back, '洗濯', THURSDAY)).toBe('完了');
    expect(names(back)).not.toContain('読書');
    expect(names(back)).toEqual(expect.arrayContaining(['新しい', '電話', '歯医者']));
    expect(isLockedOn(back, THURSDAY)).toBe(true);
    expect(itemNamed(back, '買い物').content.minutes).toBe(50);
    expect(isNewDay(back, THURSDAY)).toBe(true);
  });

  test('日付をまたいで戻しても、残ったものがあるので、案内が出る', () => {
    const before = pick(add(EMPTY_DOC, WEDNESDAY, input('読書')), WEDNESDAY, '読書');
    const result = reset(before, WEDNESDAY);
    const next = open(result, THURSDAY);
    expect(isNewDay(next, THURSDAY)).toBe(false);
    const back = open(undo(next, THURSDAY, before, result), THURSDAY);
    expect(rowOf(back, '読書', THURSDAY)).toBe('選んだ');
    expect(isNewDay(back, THURSDAY)).toBe(true);
  });
});

/** 2つの端末が離れたまま変えた内容を、両方の順で合わせる */
const join = (a: Doc, b: Doc, day: number, where = '') => {
  const [one, other] = [mergeDocs(a, b), mergeDocs(b, a)];
  expect(sameDoc(one, other), where).toBe(true);
  expect(sameDoc(mergeDocs(one, a), one), where).toBe(true);
  const [left, right] = [open(one, day), open(other, day)];
  expect(seen(left, day), where).toEqual(seen(right, day));
  // どちらかが先に置き直してから、もう一度合わせても同じ
  expect(seen(open(mergeDocs(left, b), day), day), where).toEqual(seen(left, day));
  return left;
};

describe('R8・R13: 2つのタブや端末', () => {
  const base = () => open(wednesday(), THURSDAY);

  test('片方でリセットしたら、もう片方の案内も消える', () => {
    const doc = base();
    expect(isNewDay(join(reset(doc, THURSDAY), doc, THURSDAY), THURSDAY)).toBe(false);
  });

  /** もう片方がした、日付が変わった後の変更 */
  const changes: [string, (doc: Doc) => Doc, (doc: Doc) => void][] = [
    [
      '選ぶ',
      (d) => pick(d, THURSDAY, '手紙'),
      (d) => expect(rowOf(d, '手紙', THURSDAY)).toBe('選んだ'),
    ],
    [
      '外す',
      (d) => drop(d, THURSDAY, '洗濯'),
      (d) => expect(rowOf(d, '洗濯', THURSDAY)).toBe('選んでいない'),
    ],
    [
      'くり返さないものの完了',
      (d) => finish(d, THURSDAY, '読書'),
      (d) => expect(rowOf(d, '読書', THURSDAY)).toBe('完了'),
    ],
    [
      'くり返すものの完了',
      (d) => finish(d, THURSDAY, '洗濯'),
      (d) => expect(rowOf(d, '洗濯', THURSDAY)).toBe('完了'),
    ],
    [
      '時刻を決める',
      (d) => move(d, THURSDAY, '読書', at(18)),
      (d) =>
        expect(makePlan(d, THURSDAY, NOW).tasks.find(({ item }) => item.id === '読書')?.start).toBe(
          at(18),
        ),
    ],
    [
      '完了したものの名前を直す',
      (d) => edit(d, THURSDAY, '電話', { name: '電話2' }),
      (d) => expect(names(d)).toContain('電話2'),
    ],
    [
      '過ぎた予定を、今日に直す',
      (d) => edit(d, THURSDAY, '歯医者', { start: at(17), date: THURSDAY }),
      (d) => expect(eventNames(d, THURSDAY)).toEqual(['歯医者']),
    ],
    [
      '名前を直す',
      (d) => edit(d, THURSDAY, '読書', { name: '本' }),
      (d) => expect(rowOf(d, '本', THURSDAY)).toBe('選んでいない'),
    ],
    [
      '書く',
      (d) => add(d, THURSDAY, input('新しい', { repeat: [THU] })),
      (d) => expect(rowOf(d, '新しい', THURSDAY)).toBe('選んだ'),
    ],
    [
      '確定',
      (d) => act(d, THURSDAY, (doc) => setLock(doc, THURSDAY, nextStamp())),
      (d) => expect(isLockedOn(d, THURSDAY)).toBe(true),
    ],
  ];

  test.each(changes)(
    '%s: 古い内容のまま後からリセットしても、先に変えたことが残る',
    (_, change, check) => {
      const doc = open(
        add(wednesday(), WEDNESDAY, input('歯医者', { start: at(15), date: WEDNESDAY })),
        THURSDAY,
      );
      const changed = change(doc);
      check(join(changed, reset(doc, THURSDAY), THURSDAY));
      // 片方がリセットした後に変えていても、もう片方の、古い内容からのリセットに負けない
      const first = reset(doc, THURSDAY);
      const later = names(first).includes('電話') ? change(first) : first;
      join(later, reset(doc, THURSDAY), THURSDAY);
      // 逆の順
      const early = reset(doc, THURSDAY);
      check(join(early, change(doc), THURSDAY));
    },
  );

  test('両方が別々に最初のリセットをしても、くり返す項目は1回ずつ選ばれる', () => {
    const doc = base();
    const [a, b] = [reset(doc, THURSDAY), reset(doc, THURSDAY)];
    expect(chosen(join(a, b, THURSDAY), THURSDAY)).toEqual(['ごみ', '洗濯']);
    // 先にリセットして選んだものを、後の最初のリセットが消さない
    const picked = finish(pick(a, THURSDAY, '手紙'), THURSDAY, '洗濯');
    const merged = join(picked, reset(doc, THURSDAY), THURSDAY);
    expect(chosen(merged, THURSDAY).sort()).toEqual(['ごみ', '手紙', '洗濯']);
    expect(rowOf(merged, '洗濯', THURSDAY)).toBe('完了');
  });

  test('リセットの後に、もう片方から前の日の変更が届いても、前の日の分は残らない', () => {
    const doc = wednesday();
    const late = add(
      pick(doc, WEDNESDAY, '手紙'),
      WEDNESDAY,
      input('水やり', { repeat: [WED, THU] }),
    );
    const merged = join(reset(open(doc, THURSDAY), THURSDAY), late, THURSDAY);
    expect(rowOf(merged, '手紙', THURSDAY)).toBe('選んでいない');
    expect(chosen(merged, THURSDAY).sort()).toEqual(['ごみ', '水やり', '洗濯']);
  });

  test('前の日のままの画面が、新しい日の内容を置き直さない', () => {
    const doc = edit(reset(open(wednesday(), THURSDAY), THURSDAY), THURSDAY, '洗濯', {
      repeat: [WED],
    });
    expect(open(doc, WEDNESDAY)).toBe(doc);
  });

  test('一度もリセットしていない内容は、必ず負ける。後からのリセットと、元に戻したことが残る', () => {
    const doc = base();
    const result = reset(doc, THURSDAY);
    const never: Doc = { ...doc, reset: undefined };
    expect(mergeDocs(never, result).reset?.day).toBe(THURSDAY);
    const back = undo(result, THURSDAY, doc, result);
    expect(isNewDay(join(back, result, THURSDAY), THURSDAY)).toBe(true);
  });
});

describe('R9: 壊れた内容', () => {
  const stored = (extra: object) =>
    JSON.stringify({ version: 1, items: [], deleted: {}, ...extra });

  test('リセットした日と、案内を出したことが、保存して読み直しても残る', () => {
    const doc = reset(open(wednesday(), THURSDAY), THURSDAY);
    expect(sameDoc(parseDoc(JSON.stringify(doc)) as Doc, doc)).toBe(true);
    expect(parseDoc(stored({}))).not.toBeNull();
  });

  test.each([
    ['リセットの時刻がない', stored({ reset: { day: 1 } })],
    ['リセットの日が文字', stored({ reset: { at: 1, day: '水' } })],
    ['案内の日がない', stored({ opened: { isNew: true } })],
    ['案内の印が文字', stored({ opened: { day: 1, isNew: 'x' } })],
    [
      '外した日が文字',
      stored({
        items: [
          {
            id: 'a',
            createdAt: 1,
            content: { at: 1, name: 'a', minutes: 5, estimated: false },
            today: { at: 1, droppedOn: 'x' },
          },
        ],
      }),
    ],
  ])('%sなら、読めない内容として扱う', (_, text) => {
    expect(parseDoc(text)).toBeNull();
  });
});

const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
const REPEATS = [undefined, undefined, [], EVERY_DAY, [WED], [THU], [WED, THU, 4], [0, 1]];

/** 仕様の文だけから、画面と別に書いた、1つの項目の動き */
interface Model {
  repeat: number[] | undefined;
  /** 今日だけの予定の日 */
  date?: number;
  isEvent: boolean;
  state: '選んでいない' | '選んだ' | '完了';
  auto: boolean;
  /** 選んだか、時刻を決めた日 */
  setOn: number;
  /** 完了した日 */
  doneOn: number;
  /** 外した日 */
  outOn: number;
  /** 選んだ順 */
  order: number;
}

class World {
  items = new Map<string, Model>();
  isNew = false;
  isLocked = false;
  order = 0;
  day: number;
  constructor(day: number) {
    this.day = day;
  }

  picks = ({ repeat, isEvent }: Model) =>
    !isEvent && (repeat?.includes(weekdayOf(this.day)) ?? false);
  isPast = (m: Model) => m.isEvent && !m.repeat && (m.date ?? 0) < this.day;
  pick(m: Model, auto: boolean) {
    Object.assign(m, { state: '選んだ', auto, setOn: this.day, outOn: -1, order: ++this.order });
  }
  clear = (m: Model) => Object.assign(m, { state: '選んでいない', auto: false });

  nextDay(day: number) {
    this.day = day;
    this.isLocked = false;
    for (const m of this.items.values()) if (m.state === '完了' && m.repeat) this.clear(m);
    this.isNew = [...this.items.values()].some(
      (m) => (!m.isEvent && m.state !== '選んでいない') || this.isPast(m) || this.picks(m),
    );
  }
  canReset = () =>
    this.isNew ||
    [...this.items.values()].some(
      (m) => (!m.isEvent && m.state !== '選んでいない') || this.isPast(m),
    );
  count = () =>
    [...this.items.values()].filter((m) => this.picks(m) && !(this.isNew && m.outOn === this.day))
      .length;
  /** `list` は一覧の順 */
  reset(list: string[]) {
    for (const name of list) {
      const m = this.items.get(name) as Model;
      const isOut = this.isNew && m.outOn === this.day;
      if (this.isPast(m)) this.items.delete(name);
      if (m.isEvent) {
        if (!isOut) m.outOn = -1;
        continue;
      }
      const isKept =
        this.isNew &&
        m.state !== '選んでいない' &&
        (m.setOn === this.day || (m.repeat && m.state === '完了' && m.doneOn === this.day));
      if (isKept) continue;
      if (m.state === '完了' && !m.repeat) {
        this.items.delete(name);
        continue;
      }
      this.clear(m);
      if (this.picks(m) && !isOut) this.pick(m, true);
    }
    this.isNew = false;
    this.isLocked = false;
  }
}

describe('でたらめな操作でも、決まりのとおりになる', () => {
  test('R8・R2・R14: 数日にわたって、仕様の文と同じ。元に戻すと、押す前と同じ', () => {
    const counts = new Map<string, number>();
    const count = (what: string) => counts.set(what, (counts.get(what) ?? 0) + 1);
    for (const seed of seeds) {
      const random = createRandom(seed);
      let day = WEDNESDAY - 3;
      const world = new World(day);
      let doc = open(EMPTY_DOC, day);
      let made = 0;
      const write = () => {
        const name = `n${++made}`;
        const repeat = random.pick(REPEATS);
        const isEvent = random.int(0, 3) === 0;
        const extra: Partial<ContentInput> = {
          minutes: random.int(1, 20) * 5,
          ...(repeat && { repeat }),
          ...(isEvent && { start: at(random.int(9, 20)) }),
          ...(isEvent && !repeat && { date: day }),
        };
        doc = add(doc, day, input(name, extra));
        const m: Model = {
          repeat,
          isEvent,
          date: day,
          state: '選んでいない',
          auto: false,
          setOn: -1,
          doneOn: -1,
          outOn: -1,
          order: 0,
        };
        world.items.set(name, m);
        if (world.picks(m)) world.pick(m, true);
      };
      for (let i = 0; i < 4; i++) write();

      for (let i = 0; i < 80; i++) {
        const name = random.pick([...world.items.keys(), '']);
        const m = world.items.get(name);
        const what = random.pick([
          ...['書く', '選ぶ', '選ぶ', '選ぶ', '完了', '完了', '時刻', '曜日', '予定を外す'],
          ...['並べ直す', '確定', '消す', 'リセット', 'リセット', '次の日', '次の日', '開き直す'],
        ]);
        const where = `seed ${seed}, ${i}, ${what} ${name}`;
        const isLive = m && !m.isEvent && m.state === '選んだ';
        if (what === '書く') write();
        else if (what === '選ぶ' && m && !m.isEvent && m.state !== '完了') {
          if (isLive) {
            doc = drop(doc, day, name);
            Object.assign(world.clear(m), { outOn: day });
          } else {
            doc = pick(doc, day, name);
            world.pick(m, false);
          }
        } else if (what === '完了' && m && !m.isEvent && m.state !== '選んでいない') {
          if (isLive) {
            doc = finish(doc, day, name);
            Object.assign(m, { state: '完了', doneOn: day });
          } else if (m.doneOn === day) {
            doc = act(doc, day, (d) => setDone(d, viewOf(d, name, day), undefined, nextStamp()));
            m.state = '選んだ';
          }
        } else if (what === '時刻' && isLive) {
          doc = move(doc, day, name, at(random.int(9, 20)));
          m.setOn = day;
        } else if (what === '曜日' && m && !m.isEvent && m.state !== '完了') {
          const had = world.picks(m);
          const repeat = random.pick(REPEATS);
          doc = edit(doc, day, name, { repeat });
          m.repeat = repeat;
          if (!had && world.picks(m) && m.state === '選んでいない') world.pick(m, true);
          if (had && !world.picks(m) && isLive && m.auto) world.clear(m);
        } else if (what === '予定を外す' && m?.isEvent) {
          const isOut = m.outOn === day;
          doc = act(doc, day, (d) =>
            isOut
              ? bringBack(d, itemNamed(d, name), nextStamp())
              : skipToday(d, itemNamed(d, name), day, nextStamp()),
          );
          m.outOn = isOut ? -1 : day;
        } else if (what === '並べ直す') {
          const fix = random.pick([placeAgain, moveToFree]);
          doc = act(doc, day, (d) => fix(d, day, NOW, nextStamp()));
        } else if (what === '確定') {
          world.isLocked = !world.isLocked;
          doc = act(doc, day, (d) => setLock(d, world.isLocked ? day : undefined, nextStamp()));
        } else if (what === '消す' && m && random.int(0, 2) === 0) {
          doc = act(doc, day, (d) => deleteItem(d, name, nextStamp()));
          world.items.delete(name);
        } else if (what === 'リセット' && world.canReset()) {
          const result = reset(doc, day);
          const back = undo(result, day, doc, result);
          expect(seen(back, day), `${where} を元に戻す`).toEqual(seen(doc, day));
          const picked = tasksOf(result.items, day).filter(({ content }) =>
            content.repeat?.includes(weekdayOf(day)),
          );
          expect(repeatCount(doc, day), `${where} の件数`).toBe(picked.length);
          count(world.isNew ? '最初' : '2回目から');
          world.reset(names(doc));
          // 戻してから押し直しても、同じになる
          doc = random.int(0, 1) ? result : reset(back, day);
          expect(seen(doc, day), where).toEqual(seen(result, day));
        } else if (what === '次の日') {
          day += random.pick([1, 1, 1, 2, 7]);
          doc = open(doc, day);
          world.nextDay(day);
          count(world.isNew ? '案内が出た' : '案内が出ない');
        } else if (what === '開き直す') {
          doc = open(parseDoc(JSON.stringify(doc)) as Doc, day);
        }

        expect(names(doc).sort(), where).toEqual([...world.items.keys()].sort());
        for (const [name, m] of world.items) {
          if (m.isEvent) {
            const isShown =
              (m.repeat ? m.repeat.includes(weekdayOf(day)) : m.date === day) && m.outOn !== day;
            expect(eventNames(doc, day).includes(name), `${where}: ${name}`).toBe(isShown);
          } else expect(rowOf(doc, name, day), `${where}: ${name}`).toBe(m.state);
        }
        const live = [...world.items]
          .filter(
            ([, m]) =>
              !m.isEvent && (m.state === '選んだ' || (m.state === '完了' && m.doneOn === day)),
          )
          .sort(([, a], [, b]) => a.order - b.order)
          .map(([name]) => name);
        expect(chosen(doc, day), where).toEqual(live);
        expect(isNewDay(doc, day), where).toBe(world.isNew);
        expect(canReset(doc, day), where).toBe(world.canReset());
        expect(repeatCount(doc, day), where).toBe(world.count());
        expect(isLockedOn(doc, day), where).toBe(world.isLocked);
        expect(open(doc, day), `${where} の後に、書き換えない`).toBe(doc);
      }
    }
    for (const what of ['最初', '2回目から', '案内が出た', '案内が出ない'])
      expect(counts.get(what), what).toBeGreaterThan(50);
  });

  test('R8・R13: 離れた2つの端末で、片方がリセットしても、もう片方の、日付が変わった後の変更が残る', () => {
    let checked = 0;
    for (const seed of seeds) {
      const random = createRandom(seed + 900);
      const all = ['a', 'b', 'c', 'd', 'e', 'f'];
      let base = add(
        EMPTY_DOC,
        WEDNESDAY,
        ...all.map((name) => {
          const repeat = random.pick(REPEATS);
          return input(name, repeat ? { repeat } : {});
        }),
      );
      for (let day = WEDNESDAY; day < WEDNESDAY + 6; day++) {
        base = open(base, day);
        const where = `seed ${seed}, ${day}`;
        /** 項目ごとの、最後の変更の後の様子 */
        const touched = new Map<string, string>();
        const change = (doc: Doc, note: boolean): Doc => {
          const name = random.pick(names(doc));
          const row = rowOf(doc, name, day);
          const tasks = tasksOf(doc.items, day).map((item) => item.content.name);
          const kind = random.int(0, 5);
          let next = doc;
          if (kind <= 1 && row !== '完了')
            next = row === '選んだ' ? drop(doc, day, name) : pick(doc, day, name);
          else if (kind === 2 && row === '選んだ') next = finish(doc, day, name);
          else if (kind === 3 && row === '選んだ')
            next = move(doc, day, name, at(random.int(9, 20)));
          else if (kind === 4) {
            next = edit(doc, day, name, { minutes: random.int(1, 10) * 5 });
            if (note && !touched.has(name)) touched.set(name, 'ある');
            return next;
          } else if (kind === 5)
            return act(doc, day, (d) =>
              setLock(d, isLockedOn(d, day) ? undefined : day, nextStamp()),
            );
          if (next !== doc && note && (tasks.includes(name) || row === '選んでいない'))
            touched.set(name, rowOf(next, name, day));
          return next;
        };
        let [a, b] = [base, base];
        const wasNew = isNewDay(base, day);
        // 片方は、古い内容のままリセットする。前か後かは決めない
        const turn = random.int(0, 5);
        for (let i = 0; i <= 5; i++) {
          if (i === turn && canReset(a, day)) a = reset(a, day);
          b = change(b, true);
        }
        for (let i = random.int(0, 3); i > 0; i--) if (random.int(0, 1)) b = change(b, true);
        const merged = join(a, b, day, where);
        if (wasNew) {
          expect(isNewDay(merged, day), where).toBe(false);
          for (const [name, state] of touched) {
            expect(names(merged), `${where}: ${name}`).toContain(name);
            if (state !== 'ある') {
              expect(rowOf(merged, name, day), `${where}: ${name}`).toBe(state);
              checked++;
            }
          }
        }
        base = change(change(merged, false), false);
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
});
