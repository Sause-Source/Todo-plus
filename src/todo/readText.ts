import { EVERY_DAY, WEEKDAYS } from './days';

/**
 * 文の中から読み取った言葉。時間なら minutes、時刻なら start、くり返しなら repeat、
 * 時刻の範囲なら minutes と start の両方を持つ。範囲のおわりがはじまり以前なら minutes は0以下になり、
 * 24時以降（29:59 まで）なら、おわりが日をまたぐ
 */
export interface ReadWord {
  /** 読み取った部分。元の文のまま */
  text: string;
  /** 元の文の中の位置 */
  from: number;
  to: number;
  start?: number;
  minutes?: number;
  /** くり返す曜日。月曜が0で、小さい順 */
  repeat?: number[];
}

const HOUR = '(?:時間|じかん|hours?|hrs?|h)';
const MINUTE = '(?:分間?|ぷん|ふん|minutes?|mins?|m)';
const ABOUT = '(?:くらい|ぐらい|ほど|程度)?';
const DURATION =
  `約?(?:(?<hours>\\d+(?:\\.\\d+)?)\\s*${HOUR}` +
  `(?:\\s*(?<half>半|はん)|\\s*(?<rest>\\d{1,2})\\s*${MINUTE}|(?<bareRest>\\d{1,2}))?` +
  `|(?<minutes>\\d+)\\s*(?<unit>${MINUTE}))${ABOUT}`;

// 「第1」「1/2」「13:00」の数字は、読まない
const NOT_AFTER = '(?<![\\d.,:/第#-])';
/** 読み終えた言葉の代わりに置く、文には現れない文字 */
const READ = '\uE000';
const HALF_DAY = '(?:午前|午後)';
const TILDE = '[-–—−ー~〜]';

const DAY = `[${WEEKDAYS}]`;
// 「土曜日曜」は、土曜と日曜
const DAY_END = '(?:曜(?:日(?!曜))?)?';
/** 「毎日」「平日」「月〜金」「月・水・金」「毎週火曜」「毎日曜」 */
const REPEAT =
  '(?:(?<daily>毎日)|(?<workdays>平日)|(?:(?<weekly>毎週)\\s*|(?<every>毎))?' +
  `(?:(?<firstDay>${DAY})${DAY_END}\\s*${TILDE}\\s*(?<lastDay>${DAY})${DAY_END}` +
  `|(?<days>${DAY}${DAY_END}(?:[・･]?${DAY}${DAY_END})*)))`;

// 言葉の後が、空白、読点、句点、文の終わり、ほかの読み取れる言葉のときだけ読む
const END = `$|[\\s、。,${READ}]`;
const TIME_WORD =
  `\\d+(?:\\.\\d+)?\\s*(?:${HOUR}(?:半|はん|\\d{1,2}\\s*${MINUTE})?|${MINUTE})(?:$|\\s)` +
  '|(?:午前|午後)?\\d{1,2}(?::\\d\\d|時(?:半|\\d{1,2}分)?)(?:から|まで|$|[\\s、。,])';
const REPEAT_WORD = `${REPEAT.replace(/\?<\w+>/g, '?:')}(?:${END}|${TIME_WORD})`;
const BEFORE = `(?=${END}|${TIME_WORD}|${REPEAT_WORD})`;
/** 「13:00」「13時」「13時半」「13時20分」。`name` は、範囲の前後で値を分けるため */
const timeOfDay = (name: string) =>
  `(?:(?<${name}Half>${HALF_DAY})\\s*)?(?<${name}Hour>\\d{1,2})` +
  `(?::(?<${name}Colon>\\d{2})|\\s*時(?:(?<${name}Minute>\\d{1,2})\\s*分|(?<${name}Thirty>半))?)`;

const RANGE = `${timeOfDay('a')}\\s*(?:から|${TILDE})\\s*${timeOfDay('b')}(?:まで)?`;
// 「13-14時」。前の「時」がない
const SHORT_RANGE =
  `(?:(?<aHalf>${HALF_DAY})\\s*)?(?<aHour>\\d{1,2})\\s*${TILDE}\\s*` +
  `(?:(?<bHalf>${HALF_DAY})\\s*)?(?<bHour>\\d{1,2})\\s*時(?:まで)?`;

const find = (pattern: string) => new RegExp(NOT_AFTER + pattern + BEFORE, 'g');
const RANGES = [find(RANGE), find(SHORT_RANGE)];
const STARTS = [find(`${timeOfDay('a')}(?:から|\\s*${TILDE})?`)];
// 「13時20分」の20分は、時間として読まない
const DURATIONS = [find(`(?<!\\d時)${DURATION}`)];
// 前は、文の始まり、空白、読点、読み終えた言葉だけ
const REPEATS = [new RegExp(`(?<=^|[\\s、,${READ}])${REPEAT}(?=${END})`, 'g')];
const NEXT_REPEAT = new RegExp(`^${REPEAT}`);
/** はじまりのない「〜19:00」の、数字の前。「スーパー 19:00」の長音は含めない */
const UNTIL = new RegExp(`(?:[~〜]\\s*|(?:^|[\\s、。,])${TILDE})$`);
const WHOLE = new RegExp(`^${DURATION}$`);

/** 全角、大文字の違いをなくす。1文字を1文字に直すので、位置は元の文と変わらない */
export function normalize(text: string): string {
  return text
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u3000\t]/g, ' ')
    .replace(/[A-Z]/g, (c) => c.toLowerCase());
}

type Groups = Record<string, string | undefined>;

function toMinutes(groups: Groups): number {
  if (groups.hours === undefined) return Number(groups.minutes);
  const rest = groups.half ? 30 : Number(groups.rest ?? groups.bareRest ?? 0);
  return Math.round(Number(groups.hours) * 60) + rest;
}

/** 範囲のおわりは、理由を出せるように、日をまたぐ「24:00」「26時」も読む */
const HOURS = { a: 24, b: 30 };

/** 0:00 からの分。はじまりの25時のように、ない時刻なら null */
function toTimeOfDay(groups: Groups, name: 'a' | 'b', half = groups[`${name}Half`]): number | null {
  const hour = Number(groups[`${name}Hour`]);
  const minute = groups[`${name}Thirty`]
    ? 30
    : Number(groups[`${name}Colon`] ?? groups[`${name}Minute`] ?? 0);
  const hour24 = half === '午後' && hour < 12 ? hour + 12 : hour;
  return hour24 < HOURS[name] && minute < 60 ? hour24 * 60 + minute : null;
}

/** 前とつながっていないか */
const isApart = (before: string) => /^$| $/.test(before) || before.endsWith(READ);

type Reading = Pick<ReadWord, 'start' | 'minutes' | 'repeat'>;

function readRange(groups: Groups): Reading | null {
  const start = toTimeOfDay(groups, 'a');
  // 「午後1時から3時」の午後は、後ろにもかかる
  const inherited = groups.aHalf === '午後' ? '午後' : undefined;
  const end = toTimeOfDay(groups, 'b', groups.bHalf ?? inherited);
  return start === null || end === null ? null : { start, minutes: end - start };
}

function readStart(groups: Groups, before: string): Reading | null {
  // 「〜19:00」は「19時まで」のつもりで書くので、はじまりにしない
  if (UNTIL.test(before)) return null;
  // 「洗濯13時」は名前。「朝会13:30」は読む
  if (!isApart(before) && groups.aColon === undefined) return null;
  const start = toTimeOfDay(groups, 'a');
  return start === null ? null : { start };
}

function readDuration(groups: Groups, before: string): Reading | null {
  const minutes = toMinutes(groups);
  // 「クロール50m」「100m」は長さ、「Python3h」は名前の一部とみなす
  if (groups.unit === 'm' && (!isApart(before) || minutes >= 100)) return null;
  if (groups.hours !== undefined && /[a-z]$/.test(before)) return null;
  return { minutes };
}

function readRepeat(groups: Groups): Reading | null {
  if (groups.daily) return { repeat: EVERY_DAY };
  if (groups.workdays) return { repeat: EVERY_DAY.slice(0, 5) };
  const { firstDay, lastDay, days = '' } = groups;
  if (firstDay && lastDay) {
    if (groups.every) return null;
    const [first, last] = [WEEKDAYS.indexOf(firstDay), WEEKDAYS.indexOf(lastDay)];
    return first < last ? { repeat: EVERY_DAY.slice(first, last + 1) } : null;
  }
  const names = days.replace(new RegExp(`(${DAY})${DAY_END}[・･]?`, 'g'), '$1');
  const repeat = [...names].map((name) => WEEKDAYS.indexOf(name));
  // 「月の写真」の月や、「毎火」は、曜日とみなさない
  if (repeat.length === 1) return days.includes('曜') || groups.weekly ? { repeat } : null;
  // 「土木」は、曜日の並びではない
  const isInOrder = repeat.every((day, i) => i === 0 || day > (repeat[i - 1] ?? day));
  return isInOrder && !groups.every ? { repeat } : null;
}

/** 文の先頭が、くり返しの言葉の形なのに読めない（「40分土木」の「土木」） */
function startsWithFalseRepeat(text: string): boolean {
  const groups = NEXT_REPEAT.exec(text)?.groups;
  return groups !== undefined && !readRepeat(groups);
}

function findWords(text: string, keepAsName: string[]): ReadWord[] {
  const words: ReadWord[] = [];
  let left = normalize(text);
  const cover = (from: number, to: number, mark: string) => {
    left = left.slice(0, from) + mark.repeat(to - from) + left.slice(to);
  };
  /** 1つ見つけたら終わり。同じ種類が2つあれば、後ろのほうを読む */
  const search = (
    patterns: RegExp[],
    /** `before` は、言葉より前の文 */
    read: (groups: Groups, before: string) => Reading | null,
  ): boolean => {
    for (const pattern of patterns) {
      for (const match of [...left.matchAll(pattern)].reverse()) {
        const from = match.index;
        const to = from + match[0].length;
        if (keepAsName.includes(match[0])) {
          // 「13:00-14:00」を名前に戻したら、その中の時刻も読まない
          cover(from, to, '_');
          continue;
        }
        if (startsWithFalseRepeat(left.slice(to))) continue;
        const reading = read(match.groups ?? {}, left.slice(0, from));
        if (!reading) {
          // 「18時から30時」のように使えない範囲は、片方の時刻だけを読まず、全部を名前にする
          if (patterns === RANGES) cover(from, to, '_');
          continue;
        }
        words.push({ text: text.slice(from, to), from, to, ...reading });
        cover(from, to, READ);
        return true;
      }
    }
    return false;
  };

  const hasRange = search(RANGES, readRange);
  if (!hasRange) {
    search(STARTS, readStart);
    search(DURATIONS, readDuration);
  }
  search(REPEATS, readRepeat);
  return words.sort((a, b) => a.from - b.from);
}

/** 文から、読み取った言葉を除いた名前 */
function nameWithout(text: string, words: ReadWord[]): string {
  if (!words.length) return text.replace(/\s+/g, ' ').trim();
  let rest = '';
  let position = 0;
  for (const { from, to } of words) {
    rest += `${text.slice(position, from)} `;
    position = to;
  }
  rest += text.slice(position);
  return rest.replace(/\s+/g, ' ').replace(/^[ 、。,]+|[ 、。,]+$/g, '');
}

/** 書いた文を、名前と読み取った言葉に分ける。`keepAsName` は、名前に戻した言葉（normalize 済み） */
export function readText(text: string, keepAsName: string[]): { name: string; words: ReadWord[] } {
  const words = findWords(text, keepAsName);
  const name = nameWithout(text, words);
  const others = words.filter(({ repeat }) => !repeat);
  if (name || others.length === words.length) return { name, words };
  // 「毎日 30分」の毎日は、名前とみなす
  return { name: nameWithout(text, others), words: others };
}

/** 「時間」の欄の文字を分にする。数だけなら分。読めなければ null */
export function readMinutes(text: string): number | null {
  const normalized = normalize(text).trim();
  if (/^-?\d+$/.test(normalized)) return Number(normalized);
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(normalized);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const groups = WHOLE.exec(normalized)?.groups;
  return groups ? toMinutes(groups) : null;
}
