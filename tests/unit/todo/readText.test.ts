import { describe, expect, test } from 'vitest';
import { readMinutes, readText } from '../../../src/todo/readText';

const read = (text: string, keepAsName: string[] = []) => {
  const { name, word } = readText(text, keepAsName);
  return { name, minutes: word?.minutes ?? null };
};

const toFullWidth = (text: string) =>
  text.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '　');

const WRITINGS: [string, number][] = [
  ['30min', 30],
  ['30 min', 30],
  ['30mins', 30],
  ['30m', 30],
  ['30分', 30],
  ['30ぷん', 30],
  ['30ふん', 30],
  ['30分間', 30],
  ['約30分', 30],
  ['30分くらい', 30],
  ['30分ぐらい', 30],
  ['30分ほど', 30],
  ['30分程度', 30],
  ['1h', 60],
  ['1.5h', 90],
  ['0.5h', 30],
  ['1h30m', 90],
  ['1h30', 90],
  ['2 hours', 120],
  ['1hr', 60],
  ['1時間', 60],
  ['1じかん', 60],
  ['1時間半', 90],
  ['1.5時間', 90],
  ['1時間30分', 90],
  ['1時間 30分', 90],
  ['90分', 90],
];

describe('R1: 名前に続けて書いた時間を読み取る', () => {
  test.each(WRITINGS)('「洗濯 %s」は%i分', (writing, minutes) => {
    expect(read(`洗濯 ${writing}`)).toEqual({ name: '洗濯', minutes });
  });

  test.each(WRITINGS)('大文字と全角の「%s」も同じ', (writing, minutes) => {
    expect(read(`洗濯 ${writing.toUpperCase()}`)).toEqual({ name: '洗濯', minutes });
    expect(read(toFullWidth(`洗濯 ${writing}`))).toEqual({ name: '洗濯', minutes });
  });

  test.each([
    ['洗濯30min', '洗濯', 30],
    ['洗濯40分', '洗濯', 40],
    ['洗濯1h', '洗濯', 60],
    ['洗濯 40分 白い服', '洗濯 白い服', 40],
    ['40分 洗濯', '洗濯', 40],
    ['洗濯、40分。', '洗濯', 40],
    ['読書 40分 20分', '読書 40分', 20],
    ['洗濯 0分', '洗濯', 0],
    ['旅行 30時間', '旅行', 1800],
    ['30分', '', 30],
  ])('「%s」は、名前「%s」と%i分', (text, name, minutes) => {
    expect(read(text)).toEqual({ name, minutes });
  });

  test.each([
    '10分前に出る',
    '30minutesの本',
    '5mのひも',
    '第1時間目の準備',
    '3時のおやつ',
    '月の写真',
    '毎日新聞を読む',
    '100mを走る',
    'クロール100m',
    '水泳 100m',
    '24h営業の店を探す',
    '1時間目の予習',
    '土木 課題',
    '日曜大工',
    '3分クッキングを見る',
    '平日ランチの予約',
    '火曜の会議の資料',
    '水 を買う',
    '30分間スピーチの練習',
    '5分の1の地図',
    '第3土曜の当番',
    '1/2時間',
    '写真 16:9の枠',
    '水 掃除',
    'クロール50m',
    '15分早く起きる',
    '1時間30分の映画を選ぶ',
    'Python3h',
    '#30分',
    '10-20分',
  ])('「%s」は、全部が名前のまま', (text) => {
    expect(read(text)).toEqual({ name: text, minutes: null });
  });

  test.each([
    '洗濯 毎日',
    '朝会 9:30-10:00 平日',
    '歯医者 13:00',
    '歯医者 13時20分',
    '歯医者 午後3時15分',
    '会議 13時20分から14時',
  ])('くり返しと時刻はまだ読まない: 「%s」は名前のまま', (text) => {
    expect(read(text)).toEqual({ name: text, minutes: null });
  });

  test('時刻の後に書いた時間は読み、時刻は名前に残す', () => {
    expect(read('昼寝 13時半 30分')).toEqual({ name: '昼寝 13時半', minutes: 30 });
    expect(read('昼寝 13:00 30min')).toEqual({ name: '昼寝 13:00', minutes: 30 });
    expect(read('洗濯 40分 毎日')).toEqual({ name: '洗濯 毎日', minutes: 40 });
  });

  test('続いた空白は1つにする', () => {
    expect(read('  本を　 返す ').name).toBe('本を 返す');
  });

  test('読み取った言葉の位置は、元の文の位置と同じ', () => {
    const text = '洗濯　４０分 白い服';
    const { word } = readText(text, []);
    expect(word && text.slice(word.start, word.end)).toBe('４０分');
  });

  test('名前に戻した言葉は読まない。書き方の幅や大文字が違っても同じ言葉とみなす', () => {
    expect(read('休み明け 40分', ['40分'])).toEqual({ name: '休み明け 40分', minutes: null });
    expect(read('休み明け ４０分', ['40分'])).toEqual({ name: '休み明け ４０分', minutes: null });
    expect(read('読書 40分 20分', ['20分'])).toEqual({ name: '読書 20分', minutes: 40 });
  });
});

describe('R1: 「時間」の欄に入れた文字を分にする', () => {
  test.each([
    ['45', 45],
    ['４５', 45],
    [' 150 ', 150],
    ['1:15', 75],
    ['1時間15分', 75],
    ['3h', 180],
    ['30m', 30],
    ['200m', 200],
    ['0', 0],
    ['-5', -5],
  ])('「%s」は%i分', (text, minutes) => {
    expect(readMinutes(text)).toBe(minutes);
  });

  test.each(['', 'あとで', '1:75', '30分前', '1.5'])('「%s」は読めない', (text) => {
    expect(readMinutes(text)).toBeNull();
  });
});
