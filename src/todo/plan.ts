import {
  after,
  byPlaced,
  changedAt,
  dayWindow,
  type Doc,
  type Event,
  eventsOn,
  isLockedOn,
  type Item,
  placeAfterAll,
  setDone,
  spanOf,
  type Task,
  tasksOf,
  todayOf,
} from './items';
import {
  fitIn,
  freeSpans,
  longestFit,
  overlaps,
  type Span,
  startBefore,
  takeOut,
} from './schedule';
import { formatClock, formatMinutes } from './time';

/*
 * 今日やることの配置と判定。日付と時刻を渡せば、結果が決まる。
 * 一覧の「入らない」、判定、時間割は、すべて `makePlan` の結果から出す。
 */

/** 今日やることと、その始まり。まだ置いていないものは undefined、入らなかったものは null */
interface Candidate {
  item: Task;
  start: number | null | undefined;
  /** 始まりを手で決めた */
  isManual: boolean;
}

/** 時間割に置いた、または入らなかったタスク */
interface Placed extends Candidate {
  start: number | null;
}

function locate(item: Task, day: number, now: number): Candidate {
  const { slot, content, today } = item;
  const { manual, placedAt, done } = today;
  if (done) return { item, start: done.start, isManual: false };
  const placed = slot?.placedAt === placedAt && slot && slot.day >= day ? slot.start : undefined;
  // 前の日に手で決めた時刻は、新しい日に初めて置くときに過ぎていなければ、使い続ける。
  // 過ぎていれば `arrange` が spent に残し、その後のどの日にも使わない
  const isManual =
    manual !== undefined &&
    (placedAt ?? 0) > (item.spent ?? -1) &&
    (manual.day >= day || placed !== undefined || manual.start + content.minutes > now);
  return { item, start: isManual ? manual.start : placed, isManual };
}

/** 選んだもの。選んだ順 */
const candidatesOn = (items: Item[], day: number, now: number): Candidate[] =>
  tasksOf(items, day)
    .sort((a, b) => a.today.chosen.order - b.today.chosen.order || (a.id < b.id ? -1 : 1))
    .map((item) => locate(item, day, now));

/** まだ完了していないもの。選んだ順 */
const liveOn = (items: Item[], day: number, now: number) =>
  candidatesOn(items, day, now).filter(isLive);

const isLive = ({ item }: { item: Task }) => !item.today.done;

const spanOfTask = ({ item, start }: { item: Task; start: number }): Span => ({
  start,
  end: start + item.content.minutes,
});

const isPlaced = <T extends { start: number | null | undefined }>(
  task: T,
): task is T & { start: number } => typeof task.start === 'number';

/** 動かさないものを避けて、ほかを選んだ順に、最も早い空きに置く */
function place(
  tasks: Candidate[],
  events: Event[],
  usable: Span,
  now: number,
  isLocked: boolean,
): Placed[] {
  const isKept = <T extends Candidate>(task: T): task is T & { start: number } =>
    isPlaced(task) && (isLocked || task.isManual || task.start < now);
  const fixed = tasks.filter(isKept).map(spanOfTask);
  let free = freeSpans(usable, now, [...events.map(spanOf), ...fixed]);
  return tasks.map((task) => {
    if (isKept(task)) return task;
    const start = fitIn(free, task.item.content.minutes);
    if (start !== null) free = takeOut(free, spanOfTask({ item: task.item, start }));
    return { ...task, start };
  });
}

/** 項目の番号ごとの、書き換える値 */
type Changes = Map<string, Partial<Item>>;

/** `changes` にある値だけを書き換える */
function changeItems(doc: Doc, changes: Changes): Doc {
  if (!changes.size) return doc;
  const items = doc.items.map((item) => {
    const change = changes.get(item.id);
    return change ? { ...item, ...change } : item;
  });
  return { ...doc, items };
}

/**
 * 選んだものを置き直す。確定していれば、始まりのないものだけを置く。
 * 前の日の画面から置き直しても、もう新しい日の時刻があれば、新しい日のものとして残す。
 * 変わらなければ、同じ `doc` を返す。`at` は、変えた時刻
 */
export function arrange(doc: Doc, day: number, now: number, at: number): Doc {
  const events = eventsOn(doc.items, day);
  const live = liveOn(doc.items, day, now);
  const lockAt = doc.lock?.at;
  const changes: Changes = new Map();
  const placed = place(live, events, dayWindow(doc), now, isLockedOn(doc, day));
  for (const { item, start, isManual } of placed) {
    const { slot, today } = item;
    const placedAt = today.placedAt ?? 0;
    const isSpent = today.manual !== undefined && !isManual && placedAt > (item.spent ?? -1);
    const isCurrent = slot?.placedAt === placedAt && slot.day >= day;
    if (isCurrent && slot.start === start && slot.lockAt === lockAt) continue;
    const slotDay = isCurrent ? slot.day : day;
    changes.set(item.id, {
      slot: { at: after(at, slot?.at), placedAt, day: slotDay, start, lockAt },
      ...(isSpent && { spent: placedAt }),
    });
  }
  return changeItems(doc, changes);
}

/**
 * 操作のほかで変わったとき（日付が変わった、別のタブの変更が届いた）に、置き直す。
 * もう新しい日の時刻が届いていれば、前の日の画面からは触らない
 */
export function settle(doc: Doc, day: number, now: number, at: number): Doc {
  const isNewer = tasksOf(doc.items, day).some((item) => (item.slot?.day ?? 0) > day);
  return isNewer ? doc : arrange(doc, day, now, at);
}

/** 完了にする。時間割の元の時刻に残す。入らなかったものは、いま終わったことにする */
export function complete(doc: Doc, item: Item, day: number, now: number, at: number): Doc {
  const task = candidatesOn(doc.items, day, now).find((task) => task.item.id === item.id);
  const start = task?.start ?? startBefore(now, item.content.minutes);
  return setDone(doc, item, { day, start }, at);
}

/**
 * 「いまから並べ直す」。始まっているものも含めて、置いていないことにする。選んだ順は変えない。
 * 手で決めて、まだ過ぎていないものは動かさない。重なりがあれば、それも直す
 */
export function placeAgain(doc: Doc, day: number, now: number, at: number): Doc {
  let placedAt = placeAfterAll(doc, at);
  const changes: Changes = new Map();
  for (const task of liveOn(doc.items, day, now)) {
    const { item } = task;
    if (task.isManual && isPlaced(task) && spanOfTask(task).end > now) continue;
    const today = { ...item.today, manual: undefined, placedAt, at: after(at, changedAt(item)) };
    changes.set(item.id, { today });
    placedAt++;
  }
  return moveToFree(changeItems(doc, changes), day, now, at);
}

/** 「空きに移す」で、次に移すもの。なければ undefined */
function nextToMove(
  tasks: PlannedTask[],
  events: Event[],
  now: number,
  isLocked: boolean,
): PlannedTask | undefined {
  const isLate = ({ state }: PlannedTask) => state === 'late';
  const hitsEvent = (task: PlannedTask) =>
    isPlaced(task) && events.some((event) => overlaps(spanOfTask(task), spanOf(event)));
  const hasStarted = ({ start }: PlannedTask) => start !== null && start < now;
  const movedAt = ({ item, isManual }: PlannedTask) => (isManual ? (item.today.placedAt ?? 0) : 0);
  const orderOf = ({ item }: PlannedTask) => item.today.chosen.order;
  const compare = (a: PlannedTask, b: PlannedTask) => {
    if (isLate(a) || isLate(b))
      return Number(isLate(b)) - Number(isLate(a)) || orderOf(a) - orderOf(b);
    return (
      Number(hitsEvent(b)) - Number(hitsEvent(a)) ||
      Number(hasStarted(a)) - Number(hasStarted(b)) ||
      (isLocked ? byPlaced(b.item, a.item) : movedAt(a) - movedAt(b)) ||
      orderOf(b) - orderOf(a)
    );
  };
  return tasks
    .filter((task) => task.state === 'overlap' || task.isOutside || (isLocked && isLate(task)))
    .sort(compare)[0];
}

/**
 * 「空きに移す」。重なりと、使える時間の外に出たものがなくなるまで、1件ずつ移す。
 * 確定していれば、過ぎたものも移す。移したものは、自動の並びに戻る。
 * 空きに移したものは、もう重ならず、外にも出ないので、同じものを2回は選ばない
 */
export function moveToFree(doc: Doc, day: number, now: number, at: number): Doc {
  const usable = dayWindow(doc);
  const events = eventsOn(doc.items, day);
  const isLocked = isLockedOn(doc, day);
  let tasks = liveOn(doc.items, day, now).map((task) => ({ ...task, start: task.start ?? null }));
  let placedAt = placeAfterAll(doc, at);
  const changes: Changes = new Map();
  for (;;) {
    const next = nextToMove(inspect(tasks, events, usable, now), events, now, isLocked);
    if (!next) return changeItems(doc, changes);
    const { item } = next;
    const others = tasks.filter((task) => task.item !== item).filter(isPlaced);
    const free = freeSpans(usable, now, [...events.map(spanOf), ...others.map(spanOfTask)]);
    const start = fitIn(free, item.content.minutes);
    tasks = tasks.map((task) => (task.item === item ? { item, start, isManual: false } : task));
    changes.set(item.id, {
      today: { ...item.today, manual: undefined, placedAt, at: after(at, changedAt(item)) },
      slot: { at: after(at, item.slot?.at), placedAt, day, start, lockAt: doc.lock?.at },
    });
    placedAt++;
  }
}

/**
 * 操作（`before` から `result`）で自動で動いた時刻を、前に戻す。
 * その後に別のタブが置き直したものは、そのままにする。先に、ほかの値を戻しておく
 */
export function restoreSlots(doc: Doc, before: Doc, result: Doc, now: number): Doc {
  const slotsIn = ({ items }: Doc) => new Map(items.map((item) => [item.id, item.slot]));
  const [old, moved] = [slotsIn(before), slotsIn(result)];
  const changes: Changes = new Map();
  for (const item of doc.items) {
    const slot = old.get(item.id);
    const movedAt = moved.get(item.id)?.at;
    if (!slot || slot.at === movedAt || item.slot?.at !== movedAt) continue;
    if (slot.placedAt !== todayOf(item)?.placedAt) continue;
    changes.set(item.id, { slot: { ...slot, at: after(now, movedAt) } });
  }
  return changeItems(doc, changes);
}

/** タスクの状態。複数あてはまれば、先に書いたもの。ふつうは null */
export type TaskState = 'done' | 'unplaced' | 'late' | 'overlap' | 'outside' | 'manual';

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
  kind: 'outside' | 'unfit' | 'late' | 'overlap' | 'empty' | 'done' | 'fits';
  headline: string;
  detail: string;
  /** 1手で直すボタン。relay は「いまから並べ直す」、move は「空きに移す」 */
  action: 'relay' | 'move' | null;
  /** 入りきらないときの、入らないものと、使える時間の外に出たもの */
  unfit: PlannedTask[];
  /** 外せば収まるもの。なければ空 */
  advice: PlannedTask[];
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
  const live = placed
    .filter(isLive)
    .filter(isPlaced)
    .map((task) => ({ task, ...spanOfTask(task) }));
  const eventSpans = events.map(spanOf);
  return placed.map((task) => {
    if (!isPlaced(task)) return { ...task, end: null, state: 'unplaced', isOutside: false };
    const span = spanOfTask(task);
    const base = { ...task, end: span.end };
    if (!isLive(task)) return { ...base, state: 'done', isOutside: false };
    if (span.end <= now) return { ...base, state: 'late', isOutside: false };
    const isOutside = span.start < usable.start || span.end > usable.end;
    const isOverlapping =
      eventSpans.some((other) => overlaps(span, other)) ||
      live.some((other) => other.task !== task && other.end > now && overlaps(span, other));
    const plain = task.isManual ? 'manual' : null;
    const state = isOverlapping ? 'overlap' : isOutside ? 'outside' : plain;
    return { ...base, state, isOutside };
  });
}

const nameOf = ({ item }: { item: Item }) => `「${item.content.name}」`;

/** 2件までの名前。3件以上なら、件数を足す */
const namesOf = (shown: { item: Item }[], count = shown.length) =>
  shown.slice(0, 2).map(nameOf).join('と') + (count > 2 ? `など${count}件` : '');

/** 重なっているものの名前。1件だけなら、重なっている相手（予定）の名前まで書く */
function overlapDetail(overlapping: PlannedTask[], events: Event[]): string {
  const [first] = overlapping;
  if (!first || !isPlaced(first) || overlapping.length > 1) return namesOf(overlapping);
  const event = events.find((event) => overlaps(spanOf(event), spanOfTask(first)));
  return namesOf([first, ...(event ? [{ item: event }] : [])]);
}

/** 外せば全部が収まるもの。本当に外した結果で確かめる */
function advise(
  live: PlannedTask[],
  unfit: PlannedTask[],
  events: Event[],
  usable: Span,
  now: number,
  isLocked: boolean,
): PlannedTask[] {
  const fitsWithout = (removed: PlannedTask[]) => {
    const rest = live.filter((task) => !removed.includes(task));
    const placed = place(rest, events, usable, now, isLocked);
    return (
      placed.every(isPlaced) &&
      inspect(placed, events, usable, now).every(({ state }) => !state || state === 'manual')
    );
  };
  const candidates = [...live].sort(
    (a, b) =>
      Number(unfit.includes(b)) - Number(unfit.includes(a)) ||
      a.item.content.minutes - b.item.content.minutes ||
      live.indexOf(b) - live.indexOf(a),
  );
  const one = candidates.find((task) => fitsWithout([task]));
  if (one) return [one];
  return fitsWithout(unfit) ? unfit : [];
}

/**
 * 使える時間の外に出たものを、すべて空きに移せるか。本当に移した結果で確かめる。
 * 移したために、ほかのものが入らなくなるなら、移せるとは言わない
 */
function canMoveInside(doc: Doc, day: number, now: number, tasks: PlannedTask[]): boolean {
  const moved = arrange(moveToFree(doc, day, now, 0), day, now, 0);
  const starts = new Map(liveOn(moved.items, day, now).map(({ item, start }) => [item.id, start]));
  return tasks
    .filter(({ state, isOutside }) => state !== 'overlap' || isOutside)
    .every(({ item }) => starts.get(item.id) !== null);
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
  const isLocked = isLockedOn(doc, day);
  const placed = candidatesOn(doc.items, day, now).map((task) => ({
    ...task,
    start: task.start ?? null,
  }));
  const tasks = inspect(placed, events, usable, now);
  const live = tasks.filter(isLive);
  const blocks: Block[] = [
    ...events.map((item) => ({ item, ...spanOf(item) })),
    ...tasks.filter(isPlaced).map((task) => ({ item: task.item, task, ...spanOfTask(task) })),
  ].sort((a, b) => byPlaced(a.item, b.item));
  // 完了したものの時間は、空いている
  const free = freeSpans(
    usable,
    now,
    blocks.filter(({ task }) => !task || isLive(task)),
  );

  const having = (state: TaskState) => tasks.filter((task) => task.state === state);
  const [unplaced, late, overlapping] = [having('unplaced'), having('late'), having('overlap')];
  const outside = tasks.filter(({ isOutside }) => isOutside);
  const isMovable =
    outside.length > 0 && !unplaced.length && !late.length && canMoveInside(doc, day, now, live);
  const unfit = isMovable ? [] : tasks.filter((t) => t.state === 'unplaced' || t.isOutside);
  const estimated = live.filter(({ item }) => item.content.estimated).length;
  const estimatedNote = estimated ? `（${estimated}件は仮の30分で計算）` : '';
  const lengths = free.map(({ start, end }) => end - start);
  const total = lengths.reduce((sum, length) => sum + length, 0);

  const judge = (): Pick<Verdict, 'kind' | 'headline' | 'detail'> => {
    if (isMovable) {
      return { kind: 'outside', headline: '使える時間の外に出ています', detail: namesOf(outside) };
    }
    if (unfit.length) {
      const longest = Math.max(0, ...lengths);
      const room =
        longest < 5
          ? '空いている時間がありません'
          : `続けて空いているのは最長 ${formatMinutes(longest)}`;
      return { kind: 'unfit', headline: '今日中に入りきりません', detail: room + estimatedNote };
    }
    if (late.length) {
      return {
        kind: 'late',
        headline: `${late.length}件が時間を過ぎています`,
        detail: overlapping.length
          ? `時間の重なりも${overlapping.length}件あります`
          : '未完了のまま残っています',
      };
    }
    if (overlapping.length) {
      const detail = overlapDetail(overlapping, events);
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
    if (!live.length) {
      return {
        kind: 'done',
        headline: '今日やることは全部終わりました',
        detail: `空き ${formatMinutes(total)}`,
      };
    }
    return {
      kind: 'fits',
      headline: '今日中に収まります',
      detail: `空き ${formatMinutes(total)}${estimatedNote}`,
    };
  };
  const fix = late.length && !isLocked ? 'relay' : 'move';
  const advice =
    unfit.length && !late.length ? advise(live, unfit, events, usable, now, isLocked) : [];
  return {
    usable,
    tasks,
    blocks,
    free,
    room: longestFit(free),
    verdict: {
      ...judge(),
      action: isMovable || late.length || overlapping.length ? fix : null,
      unfit,
      advice,
    },
  };
}
