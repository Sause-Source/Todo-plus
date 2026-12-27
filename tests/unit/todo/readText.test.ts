import { describe, expect, test } from 'vitest';
import { readMinutes, readText } from '../../../src/todo/readText';

/** 名前と時間。時刻とくり返しは、読んだときだけ足す */
const read = (text: string, keepAsName: string[] = []) => {
  const { name, words } = readText(text, keepAsName);
  const start = words.find((word) => word.start !== undefined)?.start;
  const minutes = words.find((word) => word.minutes !== undefined)?.minutes ?? null;
  const repeat = words.find((word) => word.repeat !== undefined)?.repeat;
  return { name, minutes, ...(start !== undefined && { start }), ...(repeat && { repeat }) };
};
const at = (hours: number, minutes = 0) => hours * 60 + minutes;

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

  test('続いた空白は1つにする', () => {
    expect(read('  本を　 返す ').name).toBe('本を 返す');
  });

  test('読み取った言葉の位置は、元の文の位置と同じ', () => {
    const text = '洗濯　４０分 白い服';
    const [word] = readText(text, []).words;
    expect(word && text.slice(word.from, word.to)).toBe('４０分');
  });

  test('名前に戻した言葉は読まない。書き方の幅や大文字が違っても同じ言葉とみなす', () => {
    expect(read('休み明け 40分', ['40分'])).toEqual({ name: '休み明け 40分', minutes: null });
    expect(read('休み明け ４０分', ['40分'])).toEqual({ name: '休み明け ４０分', minutes: null });
    expect(read('読書 40分 20分', ['20分'])).toEqual({ name: '読書 20分', minutes: 40 });
  });
});

describe('R3: 名前に続けて書いた時刻を読み取る', () => {
  const RANGES: [string, number, number][] = [
    ['13:00-14:00', at(13), 60],
    ['13時から14時', at(13), 60],
    ['13時半から15時', at(13, 30), 90],
    ['13時20分から14時', at(13, 20), 40],
    ['13-14時', at(13), 60],
    ['午後1時から3時', at(13), 120],
    ['午後1時から3時まで', at(13), 120],
    ['13:00から14:00まで', at(13), 60],
    ['13:00〜14:00', at(13), 60],
    ['13:00 ~ 14:00', at(13), 60],
    ['13時ー14時', at(13), 60],
    ['午後1-3時', at(13), 120],
    ['午前10時から午後1時', at(10), 180],
    ['午後12時から1時', at(12), 60],
    ['9:30-10:00', at(9, 30), 30],
    ['0:00-23:59', 0, 1439],
    // おわりが24時以降なら、理由を出せるように読み取る
    ['18:00-24:00', at(18), 360],
    ['18時から24時', at(18), 360],
    ['18-24時', at(18), 360],
    ['午後6時から24時まで', at(18), 360],
    ['22:00-26:00', at(22), 240],
    ['22時から26時', at(22), 240],
    ['5:00-29:59', at(5), 1499],
  ];
  const STARTS: [string, number][] = [
    ['13:00', at(13)],
    ['15時', at(15)],
    ['13:00から', at(13)],
    ['15時から', at(15)],
    ['19時〜', at(19)],
    ['19:00〜', at(19)],
    ['19:00~', at(19)],
    ['19:00-', at(19)],
    ['19時ー', at(19)],
    ['19時半〜', at(19, 30)],
    ['19時 〜', at(19)],
    ['午後7時〜', at(19)],
    ['13時半', at(13, 30)],
    ['13時20分', at(13, 20)],
    ['午後3時', at(15)],
    ['午後3時15分', at(15, 15)],
    ['午前9:30', at(9, 30)],
    ['9:05', at(9, 5)],
  ];

  test.each(RANGES)('「会議 %s」は、はじまりと長さ', (writing, start, minutes) => {
    const expected = { name: '会議', start, minutes };
    expect(read(`会議 ${writing}`)).toEqual(expected);
    expect(read(toFullWidth(`会議 ${writing}`))).toEqual(expected);
  });

  test.each(STARTS)('「会議 %s」は、はじまりだけ', (writing, start) => {
    const expected = { name: '会議', start, minutes: null };
    expect(read(`会議 ${writing}`)).toEqual(expected);
    expect(read(toFullWidth(`会議 ${writing}`))).toEqual(expected);
  });

  test.each([
    ['歯医者 15時 45分', '歯医者', at(15), 45],
    ['昼寝 13時半 30分', '昼寝', at(13, 30), 30],
    ['昼寝 30分 13時半', '昼寝', at(13, 30), 30],
    ['昼寝 13:00 30min', '昼寝', at(13), 30],
    ['会議 13:00から45分', '会議', at(13), 45],
    ['会議 45分13:00', '会議', at(13), 45],
    ['飲み会19:00〜', '飲み会', at(19), null],
    ['飲み会 19時〜、駅前', '飲み会 、駅前', at(19), null],
    ['飲み会 19時〜 2時間', '飲み会', at(19), 120],
    ['飲み会 19時〜2時間', '飲み会', at(19), 120],
    ['飲み会 19時〜2時間半', '飲み会', at(19), 150],
    ['飲み会 19時から1時間30分', '飲み会', at(19), 90],
    ['会議 13 時から 14 時', '会議', at(13), 60],
    ['会議 13 時 20 分', '会議', at(13), 20],
    ['朝会13:30-14:00', '朝会', at(13, 30), 30],
    ['朝会13:30', '朝会', at(13, 30), null],
    ['13:00 会議 資料', '会議 資料', at(13), null],
    ['会議、13:00。', '会議', at(13), null],
    ['会議 13:00 15:00', '会議 13:00', at(15), null],
    ['会議 9:00-10:00 13:00-15:00', '会議 9:00-10:00', at(13), 120],
    ['13:00', '', at(13), null],
  ])('「%s」は、名前「%s」', (text, name, start, minutes) => {
    expect(read(text)).toEqual({ name, start, minutes });
  });

  test('範囲を読んだら、ほかの時間は名前に残す', () => {
    expect(read('会議 13:00-14:00 30分')).toEqual({
      name: '会議 30分',
      start: at(13),
      minutes: 60,
    });
  });

  test('おわりがはじまり以前の範囲も、理由を出せるように読み取る', () => {
    expect(read('会議 14:00-13:00')).toMatchObject({ name: '会議', start: at(14), minutes: -60 });
  });

  test.each([
    '洗濯13時',
    '会議 25:00',
    '会議 13:60',
    '会議 25:00-26:00',
    '会議 25時から26時',
    '会議 24:00',
    '会議 24時',
    '会議 24:00-25:00',
    '会議 24時〜',
    '会議 18:00-30:00',
    '会議 18時から30時',
    '会議 18-30時',
    '会議 13:00-14:70',
    '飲み会 19時〜渋谷',
    '飲み会 19:00-渋谷',
    '洗濯19時〜',
    '7時間目',
    '写真 2/13:00',
    'バージョン1.13:00',
    '13:00発の電車',
  ])('「%s」は、全部が名前のまま', (text) => {
    expect(read(text)).toEqual({ name: text, minutes: null });
  });

  // 「19時まで」のつもりで書いたものを、19時からの予定にしない
  test.each([
    '買い物 〜19:00',
    '買い物〜19:00',
    '買い物 〜 19:00',
    '買い物 ~19:00',
    '買い物 ー19:00',
    '買い物 〜19時',
    '買い物 〜19時半',
    '買い物 〜19時20分',
    '買い物 〜午後7時',
    '買い物 〜午後7:00',
    '〜19:00 買い物',
    '〜19:00',
  ])('はじまりのない「%s」は、全部が名前のまま', (text) => {
    expect(read(text)).toEqual({ name: text, minutes: null });
    expect(read(toFullWidth(text)).minutes).toBeNull();
    expect(read(toFullWidth(text)).start).toBeUndefined();
  });

  test('はじまりのないおわりがあっても、ほかの時刻と時間は読む', () => {
    expect(read('買い物 〜19:00 40分')).toEqual({ name: '買い物 〜19:00', minutes: 40 });
    expect(read('買い物 13:00 〜店〜19:00')).toMatchObject({ start: at(13) });
    expect(read('買い物 18:00 〜 19:00')).toEqual({ name: '買い物', start: at(18), minutes: 60 });
    expect(read('スーパー 19:00')).toMatchObject({ name: 'スーパー', start: at(19) });
    expect(read('スーパー19:00')).toMatchObject({ name: 'スーパー', start: at(19) });
  });

  test('名前に戻した時刻は、その一部も読まない', () => {
    const none = { minutes: null };
    expect(read('会議 13:00-14:00', ['13:00-14:00'])).toEqual({
      name: '会議 13:00-14:00',
      ...none,
    });
    expect(read('会議 13時20分', ['13時20分'])).toEqual({ name: '会議 13時20分', ...none });
    expect(read('会議 13時から14時', ['13時から14時'])).toEqual({
      name: '会議 13時から14時',
      ...none,
    });
    expect(read('会議 19時〜', ['19時〜'])).toEqual({ name: '会議 19時〜', ...none });
    expect(read('会議 13:00 45分', ['13:00'])).toEqual({ name: '会議 13:00', minutes: 45 });
  });

  test('読み取った言葉は、文の順に並ぶ', () => {
    const text = '昼寝 30分 13時半';
    const { words } = readText(text, []);
    expect(words.map((word) => word.text)).toEqual(['30分', '13時半']);
    expect(words.map((word) => text.slice(word.from, word.to))).toEqual(['30分', '13時半']);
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

describe('R3: 時刻と時間を続けて書いたとき', () => {
  test('時刻をはさんだ2つの時間を、1つにつなげて読まない', () => {
    const { name, words } = readText('洗濯 1h 13:00 30m', []);
    expect(words.map((word) => word.text)).toEqual(['13:00', '30m']);
    expect(name).toBe('洗濯 1h');
  });

  test('時刻のすぐ後に続けた時間も読む', () => {
    const { words } = readText('洗濯 13時から30m', []);
    expect(words.map((word) => word.text)).toEqual(['13時から', '30m']);
  });
});

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [0, 1, 2, 3, 4];

describe('R1・R2: 名前に続けて書いたくり返しを読み取る', () => {
  const WRITINGS: [string, number[]][] = [
    ['毎日', EVERY_DAY],
    ['平日', WEEKDAYS],
    ['土日', [5, 6]],
    ['月水金', [0, 2, 4]],
    ['月・水・金', [0, 2, 4]],
    ['月〜金', WEEKDAYS],
    ['月~金', WEEKDAYS],
    ['月-金', WEEKDAYS],
    ['月ー金', WEEKDAYS],
    ['火〜日', [1, 2, 3, 4, 5, 6]],
    ['火曜', [1]],
    ['火曜日', [1]],
    ['毎週火', [1]],
    ['毎週火曜', [1]],
    ['毎週火曜日', [1]],
    ['毎日曜', [6]],
    ['毎日曜日', [6]],
    ['毎土曜', [5]],
    ['毎週日', [6]],
    ['毎週 火曜', [1]],
    ['毎週月水金', [0, 2, 4]],
    ['毎週土日', [5, 6]],
    ['毎週月〜金', WEEKDAYS],
    ['月曜〜金曜', WEEKDAYS],
    ['月曜日〜金曜日', WEEKDAYS],
    ['火曜・木曜', [1, 3]],
    ['火木曜', [1, 3]],
    ['土曜日曜', [5, 6]],
    ['土曜日日曜日', [5, 6]],
    ['月火水木金土日', EVERY_DAY],
  ];

  test.each(WRITINGS)(
    '「洗濯 %s」。全角でも、名前が後でも、続きがあっても同じ',
    (writing, repeat) => {
      const expected = { name: '洗濯', minutes: null, repeat };
      expect(read(`洗濯 ${writing}`)).toEqual(expected);
      expect(read(toFullWidth(`洗濯 ${writing}`))).toEqual(expected);
      expect(read(`${writing} 洗濯`)).toEqual(expected);
      expect(read(`洗濯、${writing}。`)).toEqual(expected);
      expect(read(`洗濯 ${writing} 白い服`)).toEqual({ ...expected, name: '洗濯 白い服' });
    },
  );

  test.each(WRITINGS)('「%s」の前後に、時間と時刻をつなげて書いても読む', (writing, repeat) => {
    const long = { name: '洗濯', minutes: 40, repeat };
    expect(read(`洗濯 40分 ${writing}`)).toEqual(long);
    expect(read(`洗濯 ${writing} 40分`)).toEqual(long);
    expect(read(`洗濯 40分${writing}`)).toEqual(long);
    expect(read(`洗濯40分${writing}`)).toEqual(long);
    expect(read(`洗濯 ${writing}40分`)).toEqual(long);
    const timed = { name: '洗濯', start: at(13), repeat };
    expect(read(`洗濯 13:00${writing}`)).toEqual({ ...timed, minutes: null });
    expect(read(`洗濯 ${writing}13:00-14:00`)).toEqual({ ...timed, minutes: 60 });
    expect(read(`洗濯 ${writing} 13時半 30分`)).toEqual({
      ...timed,
      start: at(13, 30),
      minutes: 30,
    });
  });

  test.each([
    ['洗濯 40分 毎日', { name: '洗濯', minutes: 40, repeat: EVERY_DAY }],
    ['朝会 9:30-10:00 平日', { name: '朝会', start: at(9, 30), minutes: 30, repeat: WEEKDAYS }],
    ['洗濯 毎日 土日', { name: '洗濯 毎日', minutes: null, repeat: [5, 6] }],
    ['ヨガ 月曜 水曜', { name: 'ヨガ 月曜', minutes: null, repeat: [2] }],
  ])('「%s」', (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  test.each([
    ['毎日', { name: '毎日', minutes: null }],
    ['月水金', { name: '月水金', minutes: null }],
    ['土日 30分', { name: '土日', minutes: 30 }],
    ['13:00 毎日 1h', { name: '毎日', start: at(13), minutes: 60 }],
    ['毎日 平日', { name: '毎日', minutes: null, repeat: WEEKDAYS }],
  ])('名前が空になる「%s」は、くり返しの言葉を名前に戻す', (text, expected) => {
    expect(read(text)).toEqual(expected);
  });

  test.each([
    '洗濯毎日',
    '洗濯 毎日やる',
    '洗濯 毎週',
    '洗濯 毎週末',
    '洗濯 毎火',
    '洗濯 毎平日',
    '洗濯 毎週平日',
    '洗濯 火',
    '洗濯 金月',
    '洗濯 毎週金月',
    '洗濯 金曜・月曜',
    '洗濯 月月',
    '洗濯 金〜月',
    '洗濯 月〜月',
    '洗濯 月〜水・金',
    '洗濯 月・',
    '洗濯 月、水、金',
    '第3土曜 当番の表',
    '洗濯 毎日13時',
    '日 月 火',
    '月曜から金曜の予定',
    '40分毎日新聞',
    '30分土木',
  ])('「%s」は、全部が名前のまま', (text) => {
    expect(read(text)).toEqual({ name: text, minutes: null });
  });

  test('名前に戻したくり返しは、その一部も読まない', () => {
    for (const writing of ['毎日', '月〜金', '毎週火曜', '月・水・金']) {
      expect(read(`洗濯 ${writing} 40分`, [writing])).toEqual({
        name: `洗濯 ${writing}`,
        minutes: 40,
      });
    }
  });

  test('読み取った言葉の位置は、元の文の位置と同じ', () => {
    const text = '洗濯　月〜金　40分';
    const { words } = readText(text, []);
    expect(words.map(({ text }) => text)).toEqual(['月〜金', '40分']);
    expect(words.map(({ from, to }) => text.slice(from, to))).toEqual(['月〜金', '40分']);
  });
});
