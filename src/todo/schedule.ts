/*
 * 1日の中の時間の計算。予定でもタスクでも、はじまりとおわりだけを見る。
 * 時刻はすべて、0:00 からの分。
 */

export interface Span {
  start: number;
  end: number;
}

const STEP = 5;
/** 置く時刻は5分刻み */
const roundUp = (time: number) => Math.ceil(time / STEP) * STEP;

export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** `day` の中の、`now` から後で、`busy` のどれもない時間 */
export function freeSpans(day: Span, now: number, busy: Span[]): Span[] {
  const free: Span[] = [];
  let time = Math.max(day.start, now);
  for (const { start, end } of [...busy].sort((a, b) => a.start - b.start)) {
    if (time >= day.end) break;
    if (start > time) free.push({ start: time, end: Math.min(start, day.end) });
    time = Math.max(time, end);
  }
  if (time < day.end) free.push({ start: time, end: day.end });
  return free;
}

/** `minutes` が続けて入る、最も早い時刻。なければ null */
export function fitIn(free: Span[], minutes: number): number | null {
  const span = free.find(({ start, end }) => roundUp(start) + minutes <= end);
  return span ? roundUp(span.start) : null;
}

export const firstFit = (minutes: number, day: Span, now: number, busy: Span[]) =>
  fitIn(freeSpans(day, now, busy), minutes);

/** 続けて入る、最も長い時間。これより長いものは入らない */
export const longestFit = (free: Span[]) =>
  Math.max(0, ...free.map(({ start, end }) => end - roundUp(start)));

/** 空きから、置いた時間を除く */
export const takeOut = (free: Span[], taken: Span): Span[] =>
  free.flatMap((span) =>
    overlaps(span, taken)
      ? [
          { start: span.start, end: taken.start },
          { start: taken.end, end: span.end },
        ].filter(({ start, end }) => start < end)
      : [span],
  );

export interface Column {
  /** 左から何番目か。左端が0 */
  column: number;
  /** つながって重なる組の、列の数 */
  columns: number;
}

/** 重なったものを横に並べる。置いた順に渡すと、後から置いたものが必ず右になる */
export function arrangeColumns(spans: Span[]): Column[] {
  const placed: (Span & { column: number })[] = [];
  for (const span of spans) {
    const taken = placed.filter((other) => overlaps(other, span)).map((other) => other.column);
    placed.push({ ...span, column: Math.max(-1, ...taken) + 1 });
  }

  const columnsOf = new Map<Span, number>();
  let group: typeof placed = [];
  let groupEnd = 0;
  const closeGroup = () => {
    const columns = Math.max(0, ...group.map((span) => span.column + 1));
    for (const span of group) columnsOf.set(span, columns);
    group = [];
  };
  for (const span of [...placed].sort((a, b) => a.start - b.start)) {
    if (span.start >= groupEnd) closeGroup();
    group.push(span);
    groupEnd = Math.max(groupEnd, span.end);
  }
  closeGroup();
  return placed.map((span) => ({ column: span.column, columns: columnsOf.get(span) ?? 1 }));
}
