import { EVERY_DAY } from './days';
import type { ContentInput } from './items';
import { readMinutes } from './readText';
import { DEFAULT_MINUTES, LAST_MINUTE, minutesError, stepMinutes } from './time';

/** 部品（時間、くり返す、時刻）の状態。追加と編集で同じものを使う */
export interface Parts {
  time: {
    /** 部品で決めた値。null は、決めていない（仮） */
    minutes: number | null;
    /** 欄に入力中の文字。null は、入力していない */
    field: string | null;
  };
  clock: {
    on: boolean;
    /** 切っても覚えておき、入れ直したときに戻す */
    start: number | null;
    /** はじまり以前で、まだ使えないおわり。使えるおわりは、時間（長さ）に直して持つ */
    end: number | null;
  };
  repeat: {
    on: boolean;
    weekdays: number[];
  };
}

export const EMPTY_PARTS: Parts = {
  time: { minutes: null, field: null },
  clock: { on: false, start: null, end: null },
  repeat: { on: false, weekdays: [] },
};

export const partsOf = (content: ContentInput): Parts => ({
  time: { minutes: content.estimated ? null : content.minutes, field: null },
  clock: { on: content.start !== undefined, start: content.start ?? null, end: null },
  repeat: { on: content.repeat !== undefined, weekdays: content.repeat ?? [] },
});

export interface PartsReading {
  minutes: number;
  estimated: boolean;
  /** 時間の欄の文字が使えない理由。その間、minutes は前の値のまま */
  error: string | null;
  /** 時刻を決めていなければ null */
  start: number | null;
  /** 23:59 を過ぎていれば null */
  end: number | null;
  endError: string | null;
  /** くり返さなければ null。空なら、曜日を選んでいない */
  repeat: number[] | null;
}

export const END_BEFORE_START = 'おわりは、はじまりより後の時刻にしてください';
const END_TOO_LATE = 'おわりは23:59までにしてください';

export function readParts({ time, clock, repeat }: Parts): PartsReading {
  const typed = time.field === null ? null : readMinutes(time.field);
  const error = time.field === null ? null : minutesError(typed);
  const decided = typed !== null && !error ? typed : time.minutes;
  const minutes = decided ?? DEFAULT_MINUTES;
  const weekdays = repeat.on ? repeat.weekdays : null;
  const base = { minutes, estimated: decided === null, error, repeat: weekdays };

  const start = clock.on ? clock.start : null;
  if (start === null) return { ...base, start, end: null, endError: null };
  if (clock.end !== null) return { ...base, start, end: clock.end, endError: END_BEFORE_START };
  const end = start + minutes;
  return end > LAST_MINUTE
    ? { ...base, start, end: null, endError: END_TOO_LATE }
    : { ...base, start, end, endError: null };
}

export function toInput(name: string, reading: PartsReading): ContentInput {
  const { minutes, estimated, start, repeat } = reading;
  // 曜日を選ばない予定は、今日だけの予定。やりたいことなら、終わっても残すもの
  const repeats = repeat !== null && (start === null || repeat.length > 0);
  return {
    name,
    minutes,
    estimated,
    ...(start !== null && { start }),
    ...(repeats && { repeat }),
  };
}

/** 長さを決める。使えないおわりを入れてあっても、こちらが後なので忘れる */
const withTime = (parts: Parts, time: Parts['time']): Parts => ({
  ...parts,
  time,
  clock: { ...parts.clock, end: null },
});

export const setMinutes = (parts: Parts, minutes: number) =>
  withTime(parts, { minutes, field: null });

export const stepTime = (parts: Parts, direction: 1 | -1) =>
  setMinutes(parts, stepMinutes(readParts(parts).minutes, direction));

export const typeTime = (parts: Parts, field: string) => withTime(parts, { ...parts.time, field });

/** 時間の欄を離れたとき。使えない文字は、直せるように残す */
export function leaveTime(parts: Parts): Parts {
  if (parts.time.field === null) return parts;
  const { minutes, error } = readParts(parts);
  return error ? parts : { ...parts, time: { minutes, field: null } };
}

/** 「時刻を決める」を切り替える。`suggested` は、初めて入れたときのはじまり */
export const switchClock = (parts: Parts, suggested: number): Parts => ({
  ...parts,
  clock: { on: !parts.clock.on, start: parts.clock.start ?? suggested, end: null },
});

/** はじまりを変える。長さは保つ */
export function setStart(parts: Parts, start: number): Parts {
  const { end } = parts.clock;
  const moved = { ...parts, clock: { ...parts.clock, start } };
  return end !== null && end > start ? setMinutes(moved, end - start) : moved;
}

/** おわりを変える。長さが変わる */
export function setEnd(parts: Parts, end: number): Parts {
  const start = parts.clock.start ?? 0;
  return end > start
    ? setMinutes(parts, end - start)
    : { ...parts, clock: { ...parts.clock, end } };
}

export const setWeekdays = (parts: Parts, weekdays: number[]): Parts => ({
  ...parts,
  repeat: { ...parts.repeat, weekdays },
});

/** 「くり返す」を切り替える。前に選んだ曜日がなければ、毎日にする */
export function switchRepeat(parts: Parts): Parts {
  const { on, weekdays } = parts.repeat;
  return { ...parts, repeat: { on: !on, weekdays: weekdays.length ? weekdays : EVERY_DAY } };
}

export function toggleWeekday(parts: Parts, weekday: number): Parts {
  const { weekdays } = parts.repeat;
  return setWeekdays(
    parts,
    EVERY_DAY.filter((day) => weekdays.includes(day) !== (day === weekday)),
  );
}
