import { describe, expect, test } from 'vitest';
import {
  EMPTY_DRAFT,
  type Draft,
  closeDraft,
  draftError,
  isDirty,
  keepWordAsName,
  readDraft,
  touchParts,
  typeDraftText,
} from '../../../src/todo/draft';
import {
  leaveTime,
  setEnd,
  setMinutes,
  setStart,
  setWeekdays,
  stepTime,
  switchClock,
  switchRepeat,
  toggleWeekday,
  typeTime,
} from '../../../src/todo/parts';

const write = (text: string, from: Draft = EMPTY_DRAFT) => typeDraftText(from, text);
const stepDraft = (draft: Draft, direction: 1 | -1) =>
  touchParts(draft, 'time', (parts) => stepTime(parts, direction));
const typeDraftField = (draft: Draft, text: string) =>
  touchParts(draft, 'time', (parts) => typeTime(parts, text));
const leaveDraftField = (draft: Draft) => touchParts(draft, 'time', leaveTime);
/** 読み取った言葉を、すべて名前に戻す */
const keepAll = (draft: Draft) =>
  readDraft(draft).words.reduce((kept, word) => keepWordAsName(kept, word), draft);

describe('R1: 書きかけの読み取り', () => {
  test('時間を書かなければ、仮の30分になる', () => {
    expect(readDraft(write('洗濯'))).toMatchObject({ name: '洗濯', minutes: 30, estimated: true });
  });

  test('30分と書けば、仮ではない', () => {
    expect(readDraft(write('洗濯 30分'))).toMatchObject({ minutes: 30, estimated: false });
  });

  test('部品で増やすと、文の中の時間が消えて、部品の値になる', () => {
    const draft = stepDraft(write('洗濯 40分'), 1);
    expect(draft.text).toBe('洗濯');
    expect(readDraft(draft)).toMatchObject({ name: '洗濯', minutes: 45, estimated: false });
  });

  test('部品で決めた後に文に時間を書くと、文の値になる', () => {
    const draft = write('洗濯 20分', stepDraft(write('洗濯'), 1));
    expect(readDraft(draft)).toMatchObject({ name: '洗濯', minutes: 20 });
  });

  test('時間の欄に入れると、文の中の時間が消えて、欄の値になる', () => {
    const draft = typeDraftField(write('洗濯 40分 白い服'), '150');
    expect(draft.text).toBe('洗濯 白い服');
    expect(readDraft(draft)).toMatchObject({ minutes: 150, estimated: false });
  });

  test('時間の欄に使えない値を入れたまま、文に時間を書くと、文の値になる', () => {
    const draft = write('洗濯 20分', typeDraftField(write('洗濯'), 'あ'));
    expect(draftError(draft)).toBeNull();
    expect(readDraft(draft).minutes).toBe(20);
  });

  test('欄を離れると、読めた値だけが決まる', () => {
    expect(leaveDraftField(typeDraftField(write('洗濯'), '1:15')).time).toEqual({
      minutes: 75,
      field: null,
    });
    expect(leaveDraftField(typeDraftField(write('洗濯'), 'あ')).time.field).toBe('あ');
  });

  test('名前に戻した言葉は、欄にある間だけ読まず、欄が空になったら忘れる', () => {
    const kept = keepAll(write('読書 40分'));
    expect(readDraft(kept)).toMatchObject({ name: '読書 40分', estimated: true });
    expect(readDraft(write('読書 40分 朝', kept)).name).toBe('読書 40分 朝');
    expect(readDraft(write('読書 40分', write('', kept)))).toMatchObject({ minutes: 40 });
  });

  test('文が空でも、時間を決めてあれば書きかけとみなす', () => {
    expect(isDirty(EMPTY_DRAFT)).toBe(false);
    expect(isDirty(write('洗'))).toBe(true);
    expect(isDirty(stepDraft(write('40分'), 1))).toBe(true);
  });
});

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const startAt = (draft: Draft, start: number) =>
  touchParts(draft, 'clock', (parts) => setStart(parts, start));
const endAt = (draft: Draft, end: number) =>
  touchParts(draft, 'end', (parts) => setEnd(parts, end));
const switchTime = (draft: Draft) =>
  touchParts(draft, 'clock', (parts) => switchClock(parts, at(9)));

describe('R3: 時刻を、文と部品の両方で決めたとき', () => {
  test('文に書いた時刻が、部品の値になって見える', () => {
    expect(readDraft(write('会議 13:00-14:00'))).toMatchObject({
      name: '会議',
      start: at(13),
      end: at(14),
      minutes: 60,
      estimated: false,
    });
    expect(readDraft(write('歯医者 15時'))).toMatchObject({ start: at(15), estimated: true });
  });

  test('部品で決めた後に文に書くと文の値、その後で部品を触ると部品の値になる', () => {
    const byText = write('会議 15時', startAt(switchTime(write('会議')), at(10)));
    expect(readDraft(byText).start).toBe(at(15));
    const byParts = startAt(byText, at(11));
    expect(byParts.text).toBe('会議');
    expect(readDraft(byParts)).toMatchObject({ name: '会議', start: at(11) });
  });

  test('範囲は、時刻か時間のどちらを触っても、はじまりと長さの両方が部品の値になる', () => {
    const range = write('会議 13:00-14:00 資料');
    for (const [draft, start, minutes] of [
      [startAt(range, at(15)), at(15), 60],
      [endAt(range, at(15)), at(13), 120],
      [stepDraft(range, 1), at(13), 75],
    ] as const) {
      expect(draft.text).toBe('会議 資料');
      expect(readDraft(draft)).toMatchObject({ start, minutes });
    }
  });

  test('時刻だけの言葉は、時間の部品を触っても残る。逆も同じ', () => {
    const both = write('歯医者 15時 45分');
    expect(stepDraft(both, 1).text).toBe('歯医者 15時');
    expect(readDraft(stepDraft(both, 1))).toMatchObject({ start: at(15), minutes: 60 });
    expect(startAt(both, at(16)).text).toBe('歯医者 45分');
    expect(readDraft(startAt(both, at(16)))).toMatchObject({ start: at(16), minutes: 45 });
  });

  test('おわりを触ると、長さも決まるので、時間の言葉も消える', () => {
    const draft = endAt(write('歯医者 15時 45分'), at(17));
    expect(draft.text).toBe('歯医者');
    expect(readDraft(draft)).toMatchObject({ start: at(15), minutes: 120 });
  });

  test('スイッチを切ると、文の中の時刻も消える', () => {
    const draft = switchTime(write('会議 13:00-14:00'));
    expect(draft.text).toBe('会議');
    expect(readDraft(draft)).toMatchObject({ start: null, minutes: 60 });
  });

  test('くり返しを触っても、文は変わらない', () => {
    const draft = touchParts(write('会議 13:00'), 'repeat', switchRepeat);
    expect(draft.text).toBe('会議 13:00');
    expect(readDraft(draft).repeat).toHaveLength(7);
  });

  test('名前に戻すのは、押した言葉だけ', () => {
    const draft = write('歯医者 15時 45分');
    const [clock] = readDraft(draft).words;
    if (!clock) throw new Error('読めていない');
    expect(readDraft(keepWordAsName(draft, clock))).toMatchObject({
      name: '歯医者 15時',
      start: null,
      minutes: 45,
    });
  });

  test.each([
    ['会議 14:00-13:00', 'text', 'おわりは、はじまりより後の時刻にしてください'],
    ['会議 13:00-13:00', 'text', 'おわりは、はじまりより後の時刻にしてください'],
    ['会議 23:30 1h', 'text', 'おわりは23:59までにしてください'],
    ['バイト 18時から24時', 'text', 'おわりは23:59までにしてください'],
    ['バイト 22:00-26:00', 'text', 'おわりは23:59までにしてください'],
    // 長さが24時間を超えても、間違いはおわりにある
    ['バイト 5:00-29:30', 'text', 'おわりは23:59までにしてください'],
    ['13:00-14:00', 'text', '名前を書いてください'],
  ])('「%s」は追加できず、理由が出る', (text, where, message) => {
    expect(draftError(write(text))).toEqual({ where, message });
  });

  test('おわりが24時以降の範囲は、おわり、はじまり、時間のどの部品でも直せる', () => {
    const draft = write('バイト 18時から24時');
    expect(readDraft(draft)).toMatchObject({ name: 'バイト', start: at(18), minutes: 360 });
    const fixes = [
      endAt(draft, at(23)),
      touchParts(draft, 'clock', (parts) => setStart(parts, at(17))),
      stepDraft(draft, -1),
    ];
    for (const fixed of fixes) {
      expect(fixed.text).toBe('バイト');
      expect(draftError(fixed)).toBeNull();
    }
    expect(readDraft(fixes[0] ?? draft)).toMatchObject({ start: at(18), end: at(23) });
  });

  test('範囲を1文字ずつ打つ途中で、理由も、違う時刻も出ない', () => {
    const text = '会議 13:00-14:00';
    for (let length = 1; length < text.length; length++) {
      const typed = text.slice(0, length);
      const { start, endError, estimated } = readDraft(write(typed));
      expect([null, at(13)], typed).toContain(start);
      expect({ endError, estimated }, typed).toEqual({ endError: null, estimated: true });
    }
  });

  test('部品のおわりが使えないときは、おわりの欄の間違い', () => {
    expect(draftError(endAt(switchTime(write('会議')), at(8)))).toEqual({
      where: 'end',
      message: 'おわりは、はじまりより後の時刻にしてください',
    });
    // 後から文に時刻を書けば、文の値になる
    const rewritten = write('会議 13:00', endAt(switchTime(write('会議')), at(8)));
    expect(draftError(rewritten)).toBeNull();
  });
});

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const toggleRepeat = (draft: Draft) => touchParts(draft, 'repeat', switchRepeat);

describe('R2: くり返しを、文と部品の両方で決めたとき', () => {
  test('文に書いたくり返しが、部品の値になって見える', () => {
    expect(readDraft(write('洗濯 40分'))).toMatchObject({ repeat: null });
    expect(readDraft(write('洗濯 40分 毎日'))).toMatchObject({
      name: '洗濯',
      minutes: 40,
      start: null,
      repeat: EVERY_DAY,
    });
    expect(readDraft(write('朝会 9:30-10:00 平日'))).toMatchObject({
      name: '朝会',
      start: at(9, 30),
      repeat: [0, 1, 2, 3, 4],
    });
  });

  test('部品を触ると、文のくり返しだけが消えて、その値から変わる', () => {
    const draft = write('洗濯 水金 40分');
    const added = touchParts(draft, 'repeat', (parts) => toggleWeekday(parts, 6));
    expect(added.text).toBe('洗濯 40分');
    expect(readDraft(added)).toMatchObject({ name: '洗濯', minutes: 40, repeat: [2, 4, 6] });
    // 切って入れ直すと、文に書いた曜日に戻る
    expect(readDraft(toggleRepeat(draft)).repeat).toBeNull();
    expect(readDraft(toggleRepeat(toggleRepeat(draft))).repeat).toEqual([2, 4]);
  });

  test('部品で決めた後に文に書くと、文の値になる', () => {
    const byParts = toggleRepeat(write('洗濯'));
    expect(readDraft(byParts).repeat).toEqual(EVERY_DAY);
    expect(readDraft(write('洗濯 火曜', byParts)).repeat).toEqual([1]);
  });

  test('時間、時刻、おわりの部品を触っても、文のくり返しは残る', () => {
    const draft = write('朝会 9:30-10:00 平日');
    for (const touched of [stepDraft(draft, 1), startAt(draft, at(10)), endAt(draft, at(11))]) {
      expect(touched.text).toBe('朝会 平日');
      expect(readDraft(touched).repeat).toEqual([0, 1, 2, 3, 4]);
    }
  });

  test('くり返しの言葉だけなら名前になり、部品を触っても消えない', () => {
    const draft = write('毎日 30分');
    expect(readDraft(draft)).toMatchObject({ name: '毎日', minutes: 30, repeat: null });
    expect(readDraft(stepDraft(draft, 1))).toMatchObject({ name: '毎日', minutes: 45 });
    expect(readDraft(toggleRepeat(draft))).toMatchObject({ name: '毎日', repeat: EVERY_DAY });
  });

  test('前に書いて名前だったくり返しを、部品を触った後に読み直さない', () => {
    const draft = toggleRepeat(write('洗濯 毎日 土日'));
    expect(readDraft(draft)).toMatchObject({ name: '洗濯 毎日', repeat: null });
  });

  test('くり返しを名前に戻すと、選ばれず、部品も切になる', () => {
    const kept = keepAll(write('洗濯 毎日'));
    expect(readDraft(kept)).toMatchObject({ name: '洗濯 毎日', repeat: null });
  });

  test('くり返しだけを書き足しても、部品の使えないおわりは、使えるようにならない', () => {
    const wrong = endAt(switchTime(write('会議')), at(8));
    expect(draftError(write('会議 毎日', wrong))?.where).toBe('end');
  });
});

describe('R1: 書く部品を閉じたとき', () => {
  test.each(['', ' ', '　'])('文が「%s」なら、決めた時間を忘れて仮に戻す', (text) => {
    const draft = closeDraft(write(text, stepDraft(write('長押し'), 1)));
    expect(draft).toEqual(EMPTY_DRAFT);
    expect(closeDraft(typeDraftField(write(text), 'あ'))).toEqual(EMPTY_DRAFT);
  });

  test.each([
    ['時刻', (draft: Draft) => startAt(switchTime(draft), at(13))],
    ['切った時刻', (draft: Draft) => switchTime(switchTime(draft))],
    ['くり返し', (draft: Draft) => toggleRepeat(draft)],
    [
      '曜日を選んでいないくり返し',
      (draft: Draft) =>
        touchParts(toggleRepeat(draft), 'repeat', (parts) => setWeekdays(parts, [])),
    ],
  ])('%sも忘れる。閉じるまでは、書きかけとみなす', (_, set) => {
    const draft = write('', set(write('会議')));
    expect(isDirty(draft)).toBe(true);
    expect(closeDraft(draft)).toEqual(EMPTY_DRAFT);
  });

  test('文が残っていれば、何も変えない', () => {
    const draft = stepDraft(write('洗濯'), 1);
    expect(closeDraft(draft)).toBe(draft);
    const onlyTime = write('40分');
    expect(closeDraft(onlyTime)).toBe(onlyTime);
  });
});

describe('R1: 追加できない理由', () => {
  test.each([
    ['', '名前を書いてください'],
    ['　 ', '名前を書いてください'],
    ['30分', '名前を書いてください'],
    ['洗濯 0分', '時間は1分以上にしてください'],
    ['洗濯 25時間', '時間は24時間以内にしてください'],
  ])('「%s」は、書く欄の間違い', (text, message) => {
    expect(draftError(write(text))).toEqual({ where: 'text', message });
  });

  test.each([
    ['0', '時間は1分以上にしてください'],
    ['-5', '時間は1分以上にしてください'],
    ['あ', '「45」「1時間15分」のように入れてください'],
    ['', '「45」「1時間15分」のように入れてください'],
  ])('時間の欄の「%s」は、時間の欄の間違い', (field, message) => {
    expect(draftError(typeDraftField(write('洗濯'), field))).toEqual({ where: 'time', message });
  });

  test('名前と時間が使えれば、理由はない', () => {
    expect(draftError(write('洗濯 40分'))).toBeNull();
  });
});

describe('部品を触った後も、名前だった言葉は名前のまま', () => {
  test('時間の部品を触っても、前に書いた「40分」を読み直さない', () => {
    const draft = touchParts(typeDraftText(EMPTY_DRAFT, '読書 40分 20分'), 'time', (parts) =>
      setMinutes(parts, 60),
    );
    expect(readDraft(draft)).toMatchObject({ name: '読書 40分', minutes: 60 });
  });

  test('おわりを触っても、範囲の後に書いた「40分」を読み直さない', () => {
    const draft = touchParts(typeDraftText(EMPTY_DRAFT, '朝会 9:30-10:00 40分'), 'end', (parts) =>
      setEnd(parts, 540),
    );
    expect(readDraft(draft)).toMatchObject({ name: '朝会 40分', start: 570, end: 540 });
    expect(draftError(draft)?.where).toBe('end');
  });
});
