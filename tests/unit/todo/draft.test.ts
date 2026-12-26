import { describe, expect, test } from 'vitest';
import {
  EMPTY_DRAFT,
  type Draft,
  closeDraft,
  draftError,
  isDirty,
  keepWordAsName,
  leaveDraftField,
  readDraft,
  stepDraft,
  typeDraftField,
  typeDraftText,
} from '../../../src/todo/draft';

const write = (text: string, from: Draft = EMPTY_DRAFT) => typeDraftText(from, text);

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
    const kept = keepWordAsName(write('読書 40分'));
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

describe('R1: 書く部品を閉じたとき', () => {
  test.each(['', ' ', '　'])('文が「%s」なら、決めた時間を忘れて仮に戻す', (text) => {
    const draft = closeDraft(write(text, stepDraft(write('長押し'), 1)));
    expect(draft).toEqual(EMPTY_DRAFT);
    expect(closeDraft(typeDraftField(write(text), 'あ'))).toEqual(EMPTY_DRAFT);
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
