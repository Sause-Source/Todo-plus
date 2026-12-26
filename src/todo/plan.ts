import {
  after,
  byPlaced,
  dayWindow,
  type Doc,
  type Event,
  eventsOn,
  isTask,
  type Item,
  spanOf,
  type Task,
} from './items';
import { fitIn, freeSpans, longestFit, overlaps, type Span, takeOut } from './schedule';
import { formatClock, formatMinutes } from './time';

/*
 * 今日やることの配置と判定。日付と時刻を渡せば、結果が決まる。
 * 一覧の「入らない」、判定、時間割は、すべて `makePlan` の結果から出す。
 */

/** 時間割に置いた、または入らなかったタスク */
interface Placed {
  item: Task;
  start: number | null;
}

/** 選んだもの。選んだ順。まだ置いていないものは、始まりが undefined */
function tasksOn(items: Item[], day: number): { item: Task; start: number | null | undefined }[] {
  return items
    .filter(isTask)
    .sort((a, b) => a.today.chosen.order - b.today.chosen.order || (a.id < b.id ? -1 : 1))
    .map((item) => {
      const { slot, today } = item;
      const isUsable = slot && slot.placedAt === today.placedAt && slot.day >= day;
      return { item, start: isUsable ? slot.start : undefined };
    });
}

const spanOfTask = ({ item, start }: { item: Task; start: number }): Span => ({
  start,
  end: start + item.content.minutes,
});

const isPlaced = <T extends { start: number | null | undefined }>(
  task: T,
): task is T & { start: number } => typeof task.start === 'number';

/** もう始まっているものは動かさず、ほかを選んだ順に、最も早い空きに置く */
function place(
  tasks: { item: Task; start: number | null | undefined }[],
  events: Event[],
  usable: Span,
  now: number,
): Placed[] {
  const hasStarted = ({ start }: { start: number | null | undefined }) =>
    typeof start === 'number' && start < now;
  const fixed = tasks.filter(isPlaced).filter(hasStarted).map(spanOfTask);
  let free = freeSpans(usable, now, [...events.map(spanOf), ...fixed]);
  return tasks.map((task) => {
    const { item } = task;
    if (isPlaced(task) && hasStarted(task)) return { item, start: task.start };
    const start = fitIn(free, item.content.minutes);
    if (start !== null) free = takeOut(free, spanOfTask({ item, start }));
    return { item, start };
  });
}

/** 選んだものを置き直す。変わらなければ、同じ `doc` を返す。`at` は、変えた時刻 */
export function arrange(doc: Doc, day: number, now: number, at: number): Doc {
  const placed = place(tasksOn(doc.items, day), eventsOn(doc.items, day), dayWindow(doc), now);
  const changed = new Map<Item, Item>();
  for (const { item, start } of placed) {
    const { slot, today } = item;
    const placedAt = today.placedAt ?? 0;
    if (slot?.placedAt === placedAt && slot.day === day && slot.start === start) continue;
    changed.set(item, { ...item, slot: { at: after(at, slot?.at), placedAt, day, start } });
  }
  if (!changed.size) return doc;
  return { ...doc, items: doc.items.map((item) => changed.get(item) ?? item) };
}

/**
 * 操作のほかで変わったとき（日付が変わった、別のタブの変更が届いた）に、置き直す。
 * もう新しい日の時刻が届いていれば、前の日の画面からは触らない
 */
export function settle(doc: Doc, day: number, now: number, at: number): Doc {
  const isNewer = doc.items.some((item) => isTask(item) && (item.slot?.day ?? 0) > day);
  return isNewer ? doc : arrange(doc, day, now, at);
}

/** 選んだものを、始まっているものも含めて、置いていないことにする。選んだ順は変えない */
export function placeAgain(doc: Doc, now: number): Doc {
  let placedAt = after(now, ...doc.items.map((item) => item.today?.placedAt));
  const changed = new Map<Item, Item>();
  for (const { item } of tasksOn(doc.items, 0)) {
    const today = { ...item.today, placedAt, at: after(now, item.today.at) };
    changed.set(item, { ...item, today });
    placedAt++;
  }
  return { ...doc, items: doc.items.map((item) => changed.get(item) ?? item) };
}

/** 自動で置いた時刻を、操作の前に戻す */
export function restoreSlots(doc: Doc, before: Doc, now: number): Doc {
  const slots = new Map(before.items.map((item) => [item.id, item.slot]));
  return {
    ...doc,
    items: doc.items.map((item) => {
      const slot = slots.get(item.id);
      return slot ? { ...item, slot: { ...slot, at: after(now, item.slot?.at) } } : item;
    }),
  };
}

/** 気をつけることのあるタスクの状態。複数あてはまれば、先に書いたもの */
export type TaskState = 'unplaced' | 'late' | 'overlap' | 'outside';

export interface PlannedTask extends Placed {
  end: number | null;
  state: TaskState | null;
  isOutside: boolean;
}

export interface Block extends Span {
  item: Item;
  /** 予定なら undefined */
  task?: PlannedTask;
}

export interface Verdict {
  kind: 'unfit' | 'late' | 'overlap' | 'empty' | 'fits';
  headline: string;
  detail: string;
  /** 入らないものと、使える時間の外に出たもの */
  unfit: PlannedTask[];
  /** 外せば収まるもの。なければ空 */
  advice: PlannedTask[];
  /** 時間を過ぎたものの数 */
  lateCount: number;
}

export interface Plan {
  usable: Span;
  /** 選んだもの。選んだ順 */
  tasks: PlannedTask[];
  /** 時間割に出すもの。置いた順 */
  blocks: Block[];
  /** いまから使える時間の終わりまでの空き */
  free: Span[];
  /** 続けて入る、最も長い時間 */
  room: number;
  verdict: Verdict;
}

/** 置いたタスクの状態を調べる */
function inspect(placed: Placed[], events: Event[], usable: Span, now: number): PlannedTask[] {
  const live = placed.filter(isPlaced).map((task) => ({ task, ...spanOfTask(task) }));
  const eventSpans = events.map(spanOf);
  return placed.map((task) => {
    if (!isPlaced(task)) return { ...task, end: null, state: 'unplaced', isOutside: false };
    const span = spanOfTask(task);
    const base = { ...task, end: span.end };
    if (span.end <= now) return { ...base, state: 'late', isOutside: false };
    const isOutside = span.start < usable.start || span.end > usable.end;
    const isOverlapping =
      eventSpans.some((other) => overlaps(span, other)) ||
      live.some((other) => other.task !== task && other.end > now && overlaps(span, other));
    const state = isOverlapping ? 'overlap' : isOutside ? 'outside' : null;
    return { ...base, state, isOutside };
  });
}

const nameOf = ({ item }: { item: Item }) => `「${item.content.name}」`;

/** 重なっている相手の名前まで書く */
function overlapDetail(overlapping: PlannedTask[], blocks: Block[]): string {
  const [first, second] = overlapping;
  if (!first) return '';
  const mate =
    second ??
    blocks.find(
      ({ item, start, end }) =>
        item !== first.item &&
        first.start !== null &&
        overlaps({ start, end }, { start: first.start, end: first.end ?? first.start }),
    );
  const rest = overlapping.length > 2 ? `など${overlapping.length}件` : '';
  return [first, mate].map((shown) => (shown ? nameOf(shown) : '')).join('と') + rest;
}

/** 外せば全部が収まるもの。本当に外した結果で確かめる */
function advise(
  tasks: PlannedTask[],
  unfit: PlannedTask[],
  events: Event[],
  usable: Span,
  now: number,
): PlannedTask[] {
  const fitsWithout = (removed: PlannedTask[]) => {
    const rest = tasks.filter((task) => !removed.includes(task));
    const placed = place(rest, events, usable, now);
    return (
      placed.every(isPlaced) &&
      inspect(placed, events, usable, now).every(({ state }) => state === null)
    );
  };
  const candidates = [...tasks].sort(
    (a, b) =>
      Number(unfit.includes(b)) - Number(unfit.includes(a)) ||
      a.item.content.minutes - b.item.content.minutes ||
      tasks.indexOf(b) - tasks.indexOf(a),
  );
  const one = candidates.find((task) => fitsWithout([task]));
  if (one) return [one];
  return fitsWithout(unfit) ? unfit : [];
}

/** 時刻ごとの配置と判定を求める。同じ時刻なら、前の結果を使い回す */
export function createPlanner(doc: Doc, day: number): (now: number) => Plan {
  let last: { now: number; plan: Plan } | null = null;
  return (now) => {
    if (last?.now !== now) last = { now, plan: makePlan(doc, day, now) };
    return last.plan;
  };
}

export function makePlan(doc: Doc, day: number, now: number): Plan {
  const usable = dayWindow(doc);
  const events = eventsOn(doc.items, day);
  const placed = tasksOn(doc.items, day).map(({ item, start }) => ({ item, start: start ?? null }));
  const tasks = inspect(placed, events, usable, now);
  const blocks: Block[] = [
    ...events.map((item) => ({ item, ...spanOf(item) })),
    ...tasks.filter(isPlaced).map((task) => ({ item: task.item, task, ...spanOfTask(task) })),
  ].sort((a, b) => byPlaced(a.item, b.item));
  const free = freeSpans(usable, now, blocks);

  const unfit = tasks.filter(({ state, isOutside }) => state === 'unplaced' || isOutside);
  const lateCount = tasks.filter(({ state }) => state === 'late').length;
  const overlapping = tasks.filter(({ state }) => state === 'overlap');
  const estimated = tasks.filter(({ item }) => item.content.estimated).length;
  const estimatedNote = estimated ? `（${estimated}件は仮の30分で計算）` : '';
  const lengths = free.map(({ start, end }) => end - start);
  const total = lengths.reduce((sum, length) => sum + length, 0);

  const judge = (): Pick<Verdict, 'kind' | 'headline' | 'detail'> => {
    if (unfit.length) {
      const longest = Math.max(0, ...lengths);
      const room =
        longest < 5
          ? '空いている時間がありません'
          : `続けて空いているのは最長 ${formatMinutes(longest)}`;
      return { kind: 'unfit', headline: '今日中に入りきりません', detail: room + estimatedNote };
    }
    if (lateCount) {
      return {
        kind: 'late',
        headline: `${lateCount}件が時間を過ぎています`,
        detail: overlapping.length
          ? `時間の重なりも${overlapping.length}件あります`
          : '未完了のまま残っています',
      };
    }
    if (overlapping.length) {
      const detail = overlapDetail(overlapping, blocks);
      return { kind: 'overlap', headline: '時間が重なっています', detail };
    }
    if (!tasks.length) {
      return {
        kind: 'empty',
        headline: 'まだ何も選んでいません',
        detail: total
          ? `${formatClock(usable.end)}までに使える時間 ${formatMinutes(total)}`
          : '今日の空き時間はもうありません',
      };
    }
    return {
      kind: 'fits',
      headline: '今日中に収まります',
      detail: `空き ${formatMinutes(total)}${estimatedNote}`,
    };
  };
  const advice = unfit.length && !lateCount ? advise(tasks, unfit, events, usable, now) : [];
  return {
    usable,
    tasks,
    blocks,
    free,
    room: longestFit(free),
    verdict: { ...judge(), unfit, advice, lateCount },
  };
}
