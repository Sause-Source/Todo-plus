/** 文の中から読み取った、時間の言葉 */
export interface TimeWord {
  /** 読み取った部分。元の文のまま */
  text: string;
  start: number;
  end: number;
  minutes: number;
}

const HOUR = '(?:時間|じかん|hours?|hrs?|h)';
const MINUTE = '(?:分間?|ぷん|ふん|minutes?|mins?|m)';
const ABOUT = '(?:くらい|ぐらい|ほど|程度)?';
const DURATION =
  `約?(?:(?<hours>\\d+(?:\\.\\d+)?)\\s*${HOUR}` +
  `(?:\\s*(?<half>半|はん)|\\s*(?<rest>\\d{1,2})\\s*${MINUTE}|(?<bareRest>\\d{1,2}))?` +
  `|(?<minutes>\\d+)\\s*(?<unit>${MINUTE}))${ABOUT}`;

// 「第1」「1/2」「13:00」「13時20分」の数字は、時間として読まない
const NOT_AFTER = '(?<![\\d.,:/第#-])(?<!\\d時)';
// 言葉の後が、空白、読点、句点、文の終わり、ほかの読み取れる言葉のときだけ読む
const BEFORE = `(?=$|[\\s、。,]|\\d+\\s*(?:${HOUR}|${MINUTE})(?:$|\\s))`;

const IN_TEXT = new RegExp(NOT_AFTER + DURATION + BEFORE, 'g');
const WHOLE = new RegExp(`^${DURATION}$`);

/** 全角、大文字の違いをなくす。1文字を1文字に直すので、位置は元の文と変わらない */
export function normalize(text: string): string {
  return text
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u3000\t]/g, ' ')
    .replace(/[A-Z]/g, (c) => c.toLowerCase());
}

function toMinutes(groups: Record<string, string | undefined>): number {
  if (groups.hours === undefined) return Number(groups.minutes);
  const rest = groups.half ? 30 : Number(groups.rest ?? groups.bareRest ?? 0);
  return Math.round(Number(groups.hours) * 60) + rest;
}

function findTimeWord(text: string, keepAsName: string[]): TimeWord | null {
  const normalized = normalize(text);
  // 同じ種類が2つあれば、後ろのほうを読む
  for (const match of [...normalized.matchAll(IN_TEXT)].reverse()) {
    const groups = match.groups ?? {};
    const before = normalized[match.index - 1];
    const minutes = toMinutes(groups);
    // 「クロール50m」「100m」は長さ、「Python3h」は名前の一部とみなす
    if (groups.unit === 'm' && ((before && before !== ' ') || minutes >= 100)) continue;
    if (groups.hours !== undefined && before && /[a-z]/.test(before)) continue;
    if (keepAsName.includes(match[0])) continue;

    const end = match.index + match[0].length;
    return { text: text.slice(match.index, end), start: match.index, end, minutes };
  }
  return null;
}

/** 書いた文を、名前と時間に分ける。`keepAsName` は、名前に戻した言葉（normalize 済み） */
export function readText(
  text: string,
  keepAsName: string[],
): { name: string; word: TimeWord | null } {
  const word = findTimeWord(text, keepAsName);
  if (!word) return { name: text.replace(/\s+/g, ' ').trim(), word };
  const rest = `${text.slice(0, word.start)} ${text.slice(word.end)}`;
  return { name: rest.replace(/\s+/g, ' ').replace(/^[ 、。,]+|[ 、。,]+$/g, ''), word };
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
