import { EMPTY_PARTS, type Parts, type PartsReading, readParts, setMinutes } from './parts';
import { normalize, readText, type ReadWord } from './readText';
import { minutesError } from './time';

/** 書く欄の、書きかけの内容 */
export interface Draft extends Parts {
  text: string;
  /** 「名前に戻す」を押した言葉 */
  keepAsName: string[];
}

export const EMPTY_DRAFT: Draft = { text: '', keepAsName: [], ...EMPTY_PARTS };

export interface DraftReading extends PartsReading {
  name: string;
  words: ReadWord[];
  /** 文と部品を合わせた、部品の状態 */
  parts: Parts;
}

/** 文の言葉を、部品の値にする */
function applyWords(parts: Parts, words: ReadWord[]): Parts {
  let next = parts;
  for (const { start, repeat } of words) {
    if (repeat) next = { ...next, repeat: { on: true, weekdays: repeat } };
    if (start !== undefined) next = { ...next, clock: { on: true, start, end: null } };
  }
  for (const { start, minutes } of words) {
    if (minutes === undefined) continue;
    const isBackward = start !== undefined && minutes <= 0;
    next = isBackward
      ? { ...next, clock: { on: true, start, end: start + minutes } }
      : setMinutes(next, minutes);
  }
  return next;
}

/** 文と部品の両方で決めたときは、後から触ったほうが勝つ。
 *  部品を触ると文の中の言葉を消すので、言葉があれば、それが後に書いたもの */
export function readDraft(draft: Draft): DraftReading {
  const { name, words } = readText(draft.text, draft.keepAsName);
  const { time, clock, repeat } = draft;
  const parts = applyWords({ time, clock, repeat }, words);
  return { name, words, parts, ...readParts(parts) };
}

export function isDirty({ text, time, clock, repeat }: Draft): boolean {
  return (
    text !== '' ||
    time.minutes !== null ||
    time.field !== null ||
    clock.start !== null ||
    repeat.on ||
    repeat.weekdays.length > 0
  );
}

/** 部品を閉じるとき。文を消してあれば、見えない値が次の項目に付かないよう、部品の値も忘れる */
export function closeDraft(draft: Draft): Draft {
  return draft.text.trim() ? draft : EMPTY_DRAFT;
}

export function typeDraftText(draft: Draft, text: string): Draft {
  const normalized = normalize(text);
  const keepAsName = draft.keepAsName.filter((word) => normalized.includes(word));
  const { words } = readText(text, keepAsName);
  const next = { ...draft, text, keepAsName };
  // 後から文に書いたので、部品に残っていた使えない値は忘れる
  if (words.some((word) => word.minutes !== undefined)) next.time = { ...next.time, field: null };
  if (words.some((word) => !word.repeat)) next.clock = { ...next.clock, end: null };
  return next;
}

/** 触った部品。end（おわり）は、時刻と時間の両方を決める */
export type PartKind = 'time' | 'clock' | 'end' | 'repeat';

const isTaken = (word: ReadWord, kind: PartKind) =>
  (kind === 'end' && word.repeat === undefined) ||
  (kind === 'time' && word.minutes !== undefined) ||
  (kind === 'clock' && word.start !== undefined) ||
  (kind === 'repeat' && word.repeat !== undefined);

/** 部品を触る。文の中の同じ種類の言葉を消し、その値を部品に移してから変える */
export function touchParts(draft: Draft, kind: PartKind, change: (parts: Parts) => Parts): Draft {
  const { words } = readDraft(draft);
  const taken = words.filter((word) => isTaken(word, kind));
  const { time, clock, repeat } = draft;
  const parts = change(applyWords({ time, clock, repeat }, taken));
  if (!taken.length) return { ...draft, ...parts };
  let { text } = draft;
  for (const { from, to } of taken.reverse()) text = text.slice(0, from) + text.slice(to);
  text = text.replace(/\s{2,}/g, ' ').trimEnd();

  // 消した言葉の代わりに、名前だった言葉（「読書 40分 20分」の「40分」）を読み始めない
  const rest = words.filter((word) => !taken.includes(word)).map((word) => word.text);
  let { keepAsName } = draft;
  for (;;) {
    const added = readText(text, keepAsName).words.filter((word) => !rest.includes(word.text));
    if (!added.length) return { ...draft, ...parts, text, keepAsName };
    keepAsName = [...keepAsName, ...added.map((word) => normalize(word.text))];
  }
}

export function keepWordAsName(draft: Draft, word: ReadWord): Draft {
  return { ...draft, keepAsName: [...draft.keepAsName, normalize(word.text)] };
}

/** 追加できない理由と、間違いのある欄 */
export function draftError(
  draft: Draft,
): { where: 'text' | 'time' | 'end'; message: string } | null {
  const { name, words, error, minutes, endError } = readDraft(draft);
  if (!name) return { where: 'text', message: '名前を書いてください' };
  if (error) return { where: 'time', message: error };
  // 「5:00-29:30」は、長さも24時間を超えるが、直すのはおわり
  const isRange = words.some((word) => word.start !== undefined && word.minutes !== undefined);
  const message = isRange && endError ? null : minutesError(minutes);
  if (message) {
    const isInText = words.some((word) => word.minutes !== undefined);
    return { where: isInText ? 'text' : 'time', message };
  }
  if (!endError) return null;
  const isInText = words.some((word) => word.start !== undefined);
  return { where: isInText ? 'text' : 'end', message: endError };
}
