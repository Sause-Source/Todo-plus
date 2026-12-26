import { normalize, readMinutes, readText, type TimeWord } from './readText';
import { DEFAULT_MINUTES, minutesError, stepMinutes } from './time';

/** 「時間」の部品の状態。追加と編集で同じものを使う */
export interface TimeDraft {
  /** 部品で決めた値。null は、決めていない（仮） */
  minutes: number | null;
  /** 欄に入力中の文字。null は、入力していない */
  field: string | null;
}

export interface TimeReading {
  minutes: number;
  estimated: boolean;
  /** 欄の文字が使えない理由。その間、minutes は前の値のまま */
  error: string | null;
}

export function readTime(time: TimeDraft): TimeReading {
  const typed = time.field === null ? null : readMinutes(time.field);
  const error = time.field === null ? null : minutesError(typed);
  const minutes = typed !== null && !error ? typed : time.minutes;
  return { minutes: minutes ?? DEFAULT_MINUTES, estimated: minutes === null, error };
}

export function stepTime(time: TimeDraft, direction: 1 | -1): TimeDraft {
  return { minutes: stepMinutes(readTime(time).minutes, direction), field: null };
}

/** 欄を離れたとき。使えない文字は、直せるように残す */
export function leaveTimeField(time: TimeDraft): TimeDraft {
  if (time.field === null) return time;
  const { minutes, error } = readTime(time);
  return error ? time : { minutes, field: null };
}

/** 書く欄の、書きかけの内容 */
export interface Draft {
  text: string;
  /** 「名前に戻す」を押した言葉 */
  keepAsName: string[];
  time: TimeDraft;
}

export const EMPTY_DRAFT: Draft = {
  text: '',
  keepAsName: [],
  time: { minutes: null, field: null },
};

export interface DraftReading extends TimeReading {
  name: string;
  word: TimeWord | null;
}

/** 文と部品の両方で時間を決めたときは、後から触ったほうが勝つ。
 *  部品を触ると文の中の言葉を消すので、言葉があれば、それが後に書いたもの */
export function readDraft(draft: Draft): DraftReading {
  const { name, word } = readText(draft.text, draft.keepAsName);
  if (word) return { name, word, minutes: word.minutes, estimated: false, error: null };
  return { name, word, ...readTime(draft.time) };
}

export function isDirty(draft: Draft): boolean {
  return draft.text !== '' || draft.time.minutes !== null || draft.time.field !== null;
}

/** 部品を閉じるとき。文を消してあれば、見えない値が次の項目に付かないよう、部品の値も忘れる */
export function closeDraft(draft: Draft): Draft {
  return draft.text.trim() ? draft : EMPTY_DRAFT;
}

export function typeDraftText(draft: Draft, text: string): Draft {
  const normalized = normalize(text);
  const keepAsName = draft.keepAsName.filter((word) => normalized.includes(word));
  const time = readText(text, keepAsName).word ? { ...draft.time, field: null } : draft.time;
  return { text, keepAsName, time };
}

/** 文の中の時間の言葉を消し、その値を部品に移す */
function moveWordToTime(draft: Draft): Draft {
  const { word } = readDraft(draft);
  if (!word) return draft;
  const text = (draft.text.slice(0, word.start) + draft.text.slice(word.end))
    .replace(/\s{2,}/g, ' ')
    .trimEnd();
  return { ...draft, text, time: { minutes: word.minutes, field: null } };
}

export function stepDraft(draft: Draft, direction: 1 | -1): Draft {
  const moved = moveWordToTime(draft);
  return { ...moved, time: stepTime(moved.time, direction) };
}

export function typeDraftField(draft: Draft, field: string): Draft {
  const moved = moveWordToTime(draft);
  return { ...moved, time: { ...moved.time, field } };
}

export function leaveDraftField(draft: Draft): Draft {
  return { ...draft, time: leaveTimeField(draft.time) };
}

export function keepWordAsName(draft: Draft): Draft {
  const { word } = readDraft(draft);
  if (!word) return draft;
  return { ...draft, keepAsName: [...draft.keepAsName, normalize(word.text)] };
}

/** 追加できない理由と、間違いのある欄 */
export function draftError(draft: Draft): { where: 'text' | 'time'; message: string } | null {
  const reading = readDraft(draft);
  if (!reading.name) return { where: 'text', message: '名前を書いてください' };
  if (reading.error) return { where: 'time', message: reading.error };
  const message = minutesError(reading.minutes);
  return message ? { where: reading.word ? 'text' : 'time', message } : null;
}
