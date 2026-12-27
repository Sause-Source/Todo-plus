import { describe, expect, test } from 'vitest';
import {
  type ContentInput,
  type Doc,
  type Item,
  EMPTY_DOC,
  addItem,
  bringBack,
  choose,
  dayWindow,
  deleteItem,
  eventsOn,
  findWritten,
  isTask,
  mergeDocs,
  parseDoc,
  restoreToday,
  sameDoc,
  setDayWindow,
  setDone,
  skipToday,
  unchoose,
  withDate,
  writeContent,
} from '../../../src/todo/items';

const input = (name: string, minutes = 30) => ({ name, minutes, estimated: false });
const names = (doc: Doc) => doc.items.map((item) => item.content.name);
const itemOf = (doc: Doc, id: string) => {
  const item = doc.items.find((i) => i.id === id);
  if (!item) throw new Error(`${id} がない`);
  return item;
};

const two = addItem(addItem(EMPTY_DOC, input('洗濯'), 100, 'a'), input('読書'), 200, 'b');

describe('R1: 項目の追加、変更、削除', () => {
  test('新しいものが一番上に入る。時計が戻っていても同じ', () => {
    expect(names(two)).toEqual(['読書', '洗濯']);
    expect(names(addItem(two, input('買い物'), 50, 'c'))).toEqual(['買い物', '読書', '洗濯']);
  });

  test('変えても並びは変わらず、変えた時刻が進む', () => {
    const doc = writeContent(two, itemOf(two, 'a'), input('洗濯と乾燥', 60), 50);
    expect(names(doc)).toEqual(['読書', '洗濯と乾燥']);
    expect(itemOf(doc, 'a').content.at).toBeGreaterThan(100);
  });

  test('削除すると一覧から消え、内容は残さず、削除した時刻だけを残す', () => {
    const doc = deleteItem(two, 'a', 300);
    expect(names(doc)).toEqual(['読書']);
    expect(doc.deleted).toEqual({ a: 300 });
  });

  test('削除したものを書き直すと、元の場所に戻る', () => {
    const doc = writeContent(deleteItem(two, 'b', 300), itemOf(two, 'b'), input('読書'), 301);
    expect(names(doc)).toEqual(['読書', '洗濯']);
  });
});

describe('R9: 別々に変えた内容を合わせる', () => {
  const both = (a: Doc, b: Doc) => {
    const merged = mergeDocs(a, b);
    expect(sameDoc(merged, mergeDocs(b, a))).toBe(true);
    return merged;
  };

  test('別々に追加したものは、両方が残る', () => {
    const merged = both(addItem(two, input('左'), 300, 'l'), addItem(two, input('右'), 400, 'r'));
    expect(names(merged)).toEqual(['右', '左', '読書', '洗濯']);
  });

  test('同じ項目は、後の変更が残る', () => {
    const merged = both(
      writeContent(two, itemOf(two, 'a'), input('先'), 300),
      writeContent(two, itemOf(two, 'a'), input('後'), 400),
    );
    expect(names(merged)).toEqual(['読書', '後']);
  });

  test('同じ時刻の変更は、どちらから合わせても同じ結果になる', () => {
    both(
      writeContent(two, itemOf(two, 'a'), input('左'), 300),
      writeContent(two, itemOf(two, 'a'), input('右'), 300),
    );
  });

  test('片方で削除したものは、もう片方に残っていても戻らない', () => {
    expect(names(both(deleteItem(two, 'a', 300), two))).toEqual(['読書']);
  });

  test('削除の後に変えたものは残り、変えた後に削除したものは消える', () => {
    const edited = writeContent(two, itemOf(two, 'a'), input('直した'), 400);
    expect(names(both(deleteItem(two, 'a', 300), edited))).toEqual(['読書', '直した']);
    expect(names(both(deleteItem(two, 'a', 500), edited))).toEqual(['読書']);
  });

  test('あとの版が足した、知らない値を消さない', () => {
    const newer = {
      ...two,
      locked: { at: 1 },
      items: two.items.map((item) => ({ ...item, memo: { at: 1 } })),
    } as Doc;
    const merged = both(two, newer);
    expect(merged).toMatchObject({ locked: { at: 1 } });
    expect(writeContent(merged, itemOf(two, 'a'), input('直した'), 500).items).toMatchObject([
      { id: 'b', memo: { at: 1 } },
      { id: 'a', memo: { at: 1 }, content: { name: '直した' } },
    ]);
  });

  test('使える時間を片方で変え、もう片方で項目を書いても、両方が残る', () => {
    const merged = both(setDayWindow(two, 540, 1200, 300), addItem(two, input('左'), 400, 'l'));
    expect(dayWindow(merged)).toMatchObject({ start: 540, end: 1200 });
    expect(names(merged)).toEqual(['左', '読書', '洗濯']);
  });

  test('使える時間は、後の変更が残る。一度も変えていない初期値は、必ず負ける', () => {
    const early = setDayWindow(EMPTY_DOC, 540, 1200, 300);
    const late = setDayWindow(EMPTY_DOC, 600, 1260, 400);
    expect(dayWindow(both(early, late))).toMatchObject({ start: 600, end: 1260 });
    expect(dayWindow(both(two, setDayWindow(EMPTY_DOC, 540, 1200, 1))).start).toBe(540);
    // 時計が戻っていても、自分の変更が後になる
    expect(dayWindow(both(late, setDayWindow(late, 480, 1000, 5))).end).toBe(1000);
  });

  test('片方で名前を直し、もう片方で今日だけ外しても、両方が残る', () => {
    const a = itemOf(two, 'a');
    const merged = both(writeContent(two, a, input('直した'), 300), skipToday(two, a, 7, 400));
    expect(itemOf(merged, 'a')).toMatchObject({
      content: { name: '直した' },
      today: { skippedOn: 7 },
    });
  });

  test('今日だけ外したことも、削除より後の変更なら項目が残る', () => {
    const skipped = skipToday(two, itemOf(two, 'a'), 7, 400);
    expect(names(both(deleteItem(two, 'a', 300), skipped))).toEqual(['読書', '洗濯']);
    expect(names(both(deleteItem(two, 'a', 500), skipped))).toEqual(['読書']);
    expect(names(both(deleteItem(skipped, 'a', 5), skipped))).toEqual(['読書']);
  });
});

/** 2026年6月8日の月曜の番号 */
const MONDAY = 20612;
const event = (name: string, start: number, extra: Partial<ContentInput> = {}): ContentInput => ({
  ...input(name, 60),
  start,
  ...extra,
});

describe('R3: 今日にあたる予定', () => {
  const eventNames = (doc: Doc, day: number) =>
    eventsOn(doc.items, day).map((item) => item.content.name);
  const doc = [
    event('昼食', 720, { repeat: [0, 1, 2, 3, 4, 5, 6] }),
    event('授業', 600, { repeat: [0, 2] }),
    event('歯医者', 900, { date: MONDAY }),
    input('洗濯'),
  ].reduce((doc, content, i) => addItem(doc, content, 100 + i, `e${i}`), EMPTY_DOC);

  test('曜日があたるものと、日付が同じものだけ', () => {
    expect(eventNames(doc, MONDAY)).toEqual(['昼食', '授業', '歯医者']);
    expect(eventNames(doc, MONDAY + 1)).toEqual(['昼食']);
    expect(eventNames(doc, MONDAY + 2)).toEqual(['昼食', '授業']);
  });

  test('今日だけ外すと今日は出ず、次の日と次の週には出る。戻すと、また出る', () => {
    const lesson = itemOf(doc, 'e1');
    const skipped = skipToday(doc, lesson, MONDAY, 200);
    expect(eventNames(skipped, MONDAY)).toEqual(['昼食', '歯医者']);
    expect(eventNames(skipped, MONDAY + 2)).toEqual(['昼食', '授業']);
    expect(eventNames(skipped, MONDAY + 7)).toEqual(['昼食', '授業']);
    expect(eventNames(bringBack(skipped, lesson, 300), MONDAY)).toContain('授業');
  });
});

describe('R3: 予定の日付', () => {
  const past = event('歯医者', 900, { date: MONDAY });
  const today = MONDAY + 1;

  test('書いたときは、その日になる。くり返す予定と、やりたいことには付けない', () => {
    expect(withDate(event('歯医者', 900), today).date).toBe(today);
    expect(withDate(event('昼食', 720, { repeat: [0] }), today).date).toBeUndefined();
    expect(withDate(input('洗濯'), today).date).toBeUndefined();
  });

  test('過ぎた予定は、名前だけを直しても日付が変わらず、時刻かくり返しを直すと、その日になる', () => {
    const date = (change: Partial<ContentInput>, before = past) =>
      withDate({ ...past, date: undefined, ...change }, today, before).date;
    expect(date({ name: '歯科' })).toBe(MONDAY);
    expect(date({ start: 960 })).toBe(today);
    expect(date({ minutes: 90 })).toBe(today);
    expect(date({}, event('歯医者', 900, { repeat: [0] }))).toBe(today);
    expect(date({}, input('歯医者'))).toBe(today);
  });
});

describe('R5: 置いた順', () => {
  const start = [event('先', 720), event('中', 690), event('後', 660)].reduce(
    (doc, content, i) => addItem(doc, { ...content, date: MONDAY }, 100 + i, `p${i}`),
    EMPTY_DOC,
  );
  const order = (doc: Doc) => eventsOn(doc.items, MONDAY).map((item) => item.content.name);
  const edit = (doc: Doc, id: string, change: Partial<ContentInput>, now: number) => {
    const item = itemOf(doc, id);
    return writeContent(doc, item, { ...item.content, ...change }, now);
  };

  test('書いた順に並ぶ。はじまりの早さは関係ない', () => {
    expect(order(start)).toEqual(['先', '中', '後']);
  });

  test('時刻か長さを変えると最後になる。名前とくり返しを変えても変わらない', () => {
    expect(order(edit(start, 'p0', { start: 700 }, 300))).toEqual(['中', '後', '先']);
    expect(order(edit(start, 'p0', { minutes: 90 }, 300))).toEqual(['中', '後', '先']);
    expect(order(edit(start, 'p0', { name: '先（直した）' }, 300))[0]).toBe('先（直した）');
    expect(order(edit(start, 'p0', { repeat: [0], date: undefined }, 300))[0]).toBe('先');
  });

  test('前からある、やりたいことに時刻を決めると、決めたときに置いたことになる', () => {
    const wish = addItem(EMPTY_DOC, input('洗濯'), 50, 'w');
    const doc = addItem(wish, { ...event('授業', 700), date: MONDAY }, 100, 'e');
    expect(order(edit(doc, 'w', { start: 720, date: MONDAY }, 200))).toEqual(['授業', '洗濯']);
  });

  test('外した予定を戻すと最後になる', () => {
    const item = itemOf(start, 'p0');
    const back = bringBack(skipToday(start, item, MONDAY, 300), item, 400);
    expect(order(back)).toEqual(['中', '後', '先']);
  });

  test('外したのを「元に戻す」と、置いた順も外す前に戻る', () => {
    const item = itemOf(start, 'p0');
    const undone = restoreToday(skipToday(start, item, MONDAY, 300), item, 400);
    expect(order(undone)).toEqual(['先', '中', '後']);
  });

  test('変えた時刻を元に戻すと、置いた順も戻る', () => {
    const item = itemOf(start, 'p0');
    const edited = edit(start, 'p0', { start: 700 }, 300);
    expect(order(writeContent(edited, item, item.content, 400))).toEqual(['先', '中', '後']);
  });

  test('端末の時計が戻っていても、後から置いたものが最後になる', () => {
    expect(order(edit(start, 'p0', { start: 700 }, 5))).toEqual(['中', '後', '先']);
    const added = addItem(edit(start, 'p0', { start: 700 }, 900), event('新', 1), 5, 'n');
    const dated = writeContent(added, itemOf(added, 'n'), { ...event('新', 1), date: MONDAY }, 5);
    expect(order(dated)).toEqual(['中', '後', '先', '新']);
  });
});

describe('R4: 今日やることに選ぶ、外す', () => {
  const chosen = (doc: Doc) => doc.items.filter(isTask).map((item) => item.content.name);
  const pick = (doc: Doc, id: string, now: number) => choose(doc, itemOf(doc, id), MONDAY, now);

  test('選んでも、外しても、一覧の並びは変わらない。選んだ日が残る', () => {
    const doc = pick(two, 'a', 300);
    expect(names(doc)).toEqual(['読書', '洗濯']);
    expect(chosen(doc)).toEqual(['洗濯']);
    expect(itemOf(doc, 'a').today?.chosen?.day).toBe(MONDAY);
    const dropped = unchoose(doc, [itemOf(doc, 'a')], MONDAY, 400);
    expect(names(dropped)).toEqual(['読書', '洗濯']);
    expect(chosen(dropped)).toEqual([]);
  });

  test('時計が戻っていても、後から選んだものが後の順番になる', () => {
    const doc = pick(pick(two, 'a', 300), 'b', 5);
    expect(itemOf(doc, 'b').today?.chosen?.order).toBeGreaterThan(
      itemOf(doc, 'a').today?.chosen?.order ?? Infinity,
    );
  });

  test('片方で名前を直し、もう片方で選んでも、両方が残る', () => {
    const a = itemOf(two, 'a');
    const merged = mergeDocs(writeContent(two, a, input('直した'), 300), pick(two, 'a', 400));
    expect(chosen(merged)).toEqual(['直した']);
  });

  test('時刻を決めると選んだことが消え、同じ編集の中で戻すと、元の順番のまま戻る', () => {
    const doc = pick(pick(two, 'a', 300), 'b', 310);
    const a = itemOf(doc, 'a');
    const asEvent = writeContent(doc, a, event('洗濯', 700, { date: MONDAY }), 400);
    expect(chosen(asEvent)).toEqual(['読書']);
    expect(itemOf(asEvent, 'a').today?.chosen).toBeUndefined();
    const back = writeContent(asEvent, a, input('洗濯', 50), 500);
    expect(itemOf(back, 'a').today?.chosen).toEqual(a.today?.chosen);
    // 別の編集で戻しても、選んだことにはならない
    const later = writeContent(asEvent, itemOf(asEvent, 'a'), input('洗濯'), 600);
    expect(chosen(later)).toEqual(['読書']);
  });

  test('今日だけ外した予定をやりたいことに変えて選ぶと、外したことは忘れる', () => {
    const doc = addItem(EMPTY_DOC, event('昼食', 720, { date: MONDAY }), 100, 'e');
    const skipped = skipToday(doc, itemOf(doc, 'e'), MONDAY, 200);
    const wish = writeContent(skipped, itemOf(skipped, 'e'), input('昼食'), 300);
    const again = writeContent(
      pick(wish, 'e', 400),
      itemOf(wish, 'e'),
      event('昼食', 720, { date: MONDAY }),
      500,
    );
    expect(eventsOn(again.items, MONDAY)).toHaveLength(1);
  });
});

describe('R9: 前の版の内容と、壊れた内容', () => {
  const stored = (content: object, extra: object = {}, item: object = {}) =>
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 'a',
          createdAt: 1,
          content: { at: 1, name: '洗濯', minutes: 30, estimated: true, ...content },
          ...item,
        },
      ],
      deleted: {},
      ...extra,
    });

  test('T1 で保存した内容は、やりたいことと初期の使える時間として読める', () => {
    const doc = parseDoc(stored({}));
    expect(doc && names(doc)).toEqual(['洗濯']);
    expect(doc && dayWindow(doc)).toMatchObject({ start: 480, end: 1320 });
  });

  test('時刻を消して書き直すと、時刻、くり返し、日付が残らない', () => {
    const doc = parseDoc(stored({ start: 600, repeat: [0], date: 5, memo: 1 }));
    if (!doc) throw new Error('読めない');
    const next = writeContent(doc, itemOf(doc, 'a'), input('洗濯'), 10);
    expect(JSON.parse(JSON.stringify(next.items[0]?.content))).toEqual({
      name: '洗濯',
      minutes: 30,
      estimated: false,
      memo: 1,
      at: 10,
      placedAt: 10,
    });
  });

  test.each([
    ['時刻が文字', stored({ start: '9:00' })],
    ['くり返しに、ない曜日', stored({ start: 600, repeat: [9] })],
    ['日付が文字', stored({ start: 600, date: 'x' })],
    ['選んだ順がない', stored({}, {}, { today: { at: 1, chosen: { day: 5 } } })],
    ['置いた時刻が文字', stored({}, {}, { slot: { at: 1, day: 5, placedAt: 1, start: '9:00' } })],
    ['使える時間が逆', stored({}, { day: { at: 1, start: 900, end: 600 } })],
    ['使える時間に時刻がない', stored({}, { day: { start: 1 } })],
  ])('%sなら、読めない内容として扱う', (_, text) => {
    expect(parseDoc(text)).toBeNull();
  });
});

describe('R1: もう書いてあるもの', () => {
  const doc = ['夜の買い物', '買い物', '買い物メモ', '買い物リスト', '朝の買い物'].reduce(
    (doc, name, i) => addItem(doc, { name, minutes: 30, estimated: false }, i + 1, name),
    EMPTY_DOC,
  );
  const found = (items = doc.items, name = '買い物') =>
    findWritten(items, name).map((item) => item.content.name);

  test('同じ名前、その言葉で始まる名前、含む名前の順に、同じなら新しい順に2件出す', () => {
    expect(found()).toEqual(['買い物', '買い物リスト']);
    expect(found(doc.items, '買い物メ')).toEqual(['買い物メモ']);
    expect(found(doc.items, 'の買い物')).toEqual(['朝の買い物', '夜の買い物']);
  });

  test('完了したものは出さない', () => {
    const item = doc.items.find(({ id }) => id === '買い物') as Item;
    const done = setDone(doc, item, { day: 1, start: 0 }, 10);
    expect(found(done.items)).toEqual(['買い物リスト', '買い物メモ']);
  });
});
