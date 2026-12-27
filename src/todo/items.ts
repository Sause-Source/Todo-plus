import { weekdayOf } from './days';
import { normalize } from './readText';
import type { Span } from './schedule';

/*
 * 保存と共有の形。
 *
 * - 項目の値は、一緒に変わるもの同士をまとめ、まとまりごとに変えた時刻（at）を持つ。
 *   合わせるときは、まとまりごとに後の変更を残す。「書いた内容」（content）と
 *   「今日の分」（today）、全体で1つの「使える時間」（day）と「確定」（lock）がある。
 * - 自動で置いた時刻（slot）は、変更として数えない。ほかの値から計算し直せるので、
 *   共有のときに送るきっかけにしない。どの選び方に対して置いたか（slot.placedAt）を
 *   持ち、選び直したり並べ直したりすると使えなくなる。合わせた後は `settle` で
 *   置き直す。どの端末でも同じ結果になるので、書き直し合いは続かない。
 * - 確定した時刻を、確定を知らない端末が後から置き直していても、確定した時刻を残す。
 *   そのために、置いた時刻がどの確定（解除）の後のものか（slot.lockAt）を先に比べる。
 * - 新しい日の時間割は、まだ前の日の画面が後から置き直しても残す（slot.day を一番先に比べる）。
 * - 手で決めた時刻は、次の日に過ぎていれば、もう使わない。使わなくなったこと（spent）は、
 *   今日の分の変更として数えず、別に持つ。日付が変わっただけの書き直しが、ほかの端末の変更に
 *   勝たないようにするため。戻ることはないので、合わせるときは大きいほうを残す。
 * - くり返しを変えて選ばれた、外れたことは、today に書かず、変えた内容と一緒に持つ（content.byRepeat）。
 *   today に書くと、別の端末でその前に完了したことに、勝ってしまうため。
 *   いまの「今日の分」は、`itemOn` か `todayOf` で、2つを合わせて求める。
 * - 一度も変えていない today、day、lock は、値を持たない。合わせると必ず負ける。
 * - 重なったときの左右に使う「置いた時刻」（placedAt）は、置いたと数える変更と同じ
 *   まとまりに入れる。その変更を元に戻すと、一緒に戻る。
 * - 削除は、番号と時刻だけを deleted に残す。項目がその後に変わっていれば、項目が勝つ。
 * - 知らない値は消さない。値を足すだけなら version は上げない。上げるのは、
 *   前の版のアプリに読ませてはいけないときだけ。
 * - リセットと、新しい日の案内（reset、opened）の決まりは `reset.ts` にある。
 */

export interface ContentInput {
  name: string;
  minutes: number;
  /** 時間を書かなかった。30分として扱い、「仮」と出す */
  estimated: boolean;
  /** はじまりの時刻。0:00 からの分。あれば「予定」、なければ「やりたいこと」 */
  start?: number;
  /** くり返す曜日。月曜が0で、小さい順。空なら、終わっても残すだけで、自動では選ばない */
  repeat?: number[];
  /** くり返さない予定が、どの日のものか（`dayOf` の番号） */
  date?: number;
}

const sameTiming = (a: ContentInput, b: ContentInput) =>
  a.start === b.start && a.minutes === b.minutes;

export const sameInput = (a: ContentInput, b: ContentInput) =>
  a.name === b.name &&
  sameTiming(a, b) &&
  a.estimated === b.estimated &&
  a.repeat?.join() === b.repeat?.join() &&
  a.date === b.date;

export interface Content extends ContentInput {
  at: number;
  /** 書いて予定にした、または時刻や時間を変えた時刻 */
  placedAt?: number;
  /** 最後に今日の分へ影響した、くり返しの変更 */
  byRepeat?: ByRepeat;
}

/** くり返しの変更で、今日の分がどう変わるか。その後に今日の分を変えていれば、使わない */
export interface ByRepeat {
  /** 変えた時刻 */
  at: number;
  /** 変えた日 */
  day: number;
  /** その日の曜日が新しく入った。まだ選んでいなければ、こう選ばれる */
  chosen?: Chosen;
  /** その日の曜日が消えた。くり返しで選ばれ、まだ完了していなければ、外れる */
  isDropped?: boolean;
}

export interface Today {
  at: number;
  /** 予定を、今日だけ外した日 */
  skippedOn?: number;
  /** やりたいことを、自分で今日から外した日。選び直すと消える */
  droppedOn?: number;
  /** 選んだ、動かした時刻。予定なら、外したのを戻した時刻 */
  placedAt?: number;
  /** 今日やることに選んでいる */
  chosen?: Chosen;
  /** 手で決めた始まりと、決めた日 */
  manual?: DayTime;
  /** 完了した日と、時間割に残す始まり */
  done?: DayTime;
}

export interface DayTime {
  /** `dayOf` の番号 */
  day: number;
  start: number;
}

export interface Chosen {
  /** 選んだか、時刻を決めた日 */
  day: number;
  /** 選んだ順。小さいほうから先に置く */
  order: number;
  /** 自分で選んだのではなく、くり返しで選ばれた */
  auto?: boolean;
}

/** 自動で置いた時刻 */
export interface Slot {
  at: number;
  /** 置いたときの、今日の分の placedAt。違っていれば、置き直す */
  placedAt: number;
  /** どの日の時間割か */
  day: number;
  /** 入る所がなければ null */
  start: number | null;
  /** 置いたときの、確定の at。一度も確定していなければ持たない */
  lockAt?: number;
}

export interface Item {
  /** 端末が違っても重ならない番号 */
  id: string;
  /** 書いた時刻。一覧の並び順に使い、後から変えない */
  createdAt: number;
  content: Content;
  today?: Today;
  slot?: Slot;
  /** 今日の分の placedAt がこの値までのとき、前の日に手で決めた時刻は、もう使わない */
  spent?: number;
}

export interface DayWindow extends Span {
  at: number;
}

export interface Lock {
  at: number;
  /** 確定した日。日付が変わると、確定していないことになる。解除したら undefined */
  day?: number;
}

export interface Reset {
  at: number;
  /** 最後にリセットした日。最初のリセットを元に戻したら undefined */
  day?: number;
}

/** 日付が変わって初めて開いたときに決めた、その日の案内 */
export interface Opened {
  /** 決めた日 */
  day: number;
  /** リセットするまで、新しい日の案内を出す */
  isNew: boolean;
}

export interface Doc {
  version: 1;
  /** 新しく書いたものから順に並ぶ */
  items: Item[];
  /** 削除した項目の番号と、削除した時刻 */
  deleted: Record<string, number>;
  /** 使える時間 */
  day?: DayWindow;
  /** 予定の確定 */
  lock?: Lock;
  reset?: Reset;
  opened?: Opened;
}

export const EMPTY_DOC: Doc = { version: 1, items: [], deleted: {} };

export function newId(): string {
  // randomUUID は https でないと使えず、開発中にスマホで開けなくなる
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 端末の時計が戻っていても、前の変更より後の時刻にする */
export const after = (now: number, ...earlier: (number | undefined)[]) =>
  Math.max(now, ...earlier.map((at) => (at ?? -1) + 1));

/** 一覧の順に並べる */
export const sorted = (items: Item[]) =>
  [...items].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));

/** 今日やることから外したときに、消える値 */
export const NOT_CHOSEN = { chosen: undefined, manual: undefined, done: undefined };

/** 今日の分に、くり返しの変更を反映する。変わらなければ、同じ値を返す */
function followRepeat(today: Today | undefined, byRepeat: ByRepeat | undefined) {
  if (!byRepeat || (today && today.at > byRepeat.at)) return today;
  const { at, day, chosen, isDropped } = byRepeat;
  // 前の日に完了したものは、もう今日の分ではない
  const isPast = today?.done !== undefined && today.done.day < day;
  if (chosen) {
    if (today?.chosen && !isPast) return today;
    const placed = { skippedOn: undefined, droppedOn: undefined, chosen, placedAt: chosen.order };
    return { ...today, ...NOT_CHOSEN, ...placed, at };
  }
  const isOut = isDropped && today?.chosen?.auto && !today.done;
  return isPast || isOut ? { ...today, ...NOT_CHOSEN, at } : today;
}

/** くり返しの変更も合わせた、いまの「今日の分」 */
export const todayOf = (item: Item): Today | undefined =>
  isEvent(item) ? item.today : followRepeat(item.today, item.content.byRepeat);

const itemsOn = new WeakMap<Item, Map<number, Item>>();

/**
 * その日の項目。「今日の分」に、くり返しの変更を合わせる。前の日に完了したくり返す項目は、
 * 選んでいないものに戻す。同じ項目と日付なら、同じものを返す。変わらなければ `item` を返す
 */
export function itemOn(item: Item, day: number): Item {
  let known = itemsOn.get(item);
  if (!known) itemsOn.set(item, (known = new Map<number, Item>()));
  let result = known.get(day);
  if (!result) {
    let today = todayOf(item);
    const { repeat, byRepeat } = item.content;
    if (repeat && today?.done && today.done.day < day) {
      // くり返しの変更より後にして、結果にもう一度合わせても、選ばれないようにする
      today = { ...today, ...NOT_CHOSEN, at: Math.max(today.at, (byRepeat?.at ?? 0) + 1) };
    }
    result = today === item.today ? item : { ...item, today };
    known.set(day, result);
  }
  return result;
}

/** 重なったとき、後のものほど右に出す */
const placedAt = (item: Item) =>
  Math.max(item.content.placedAt ?? item.createdAt, todayOf(item)?.placedAt ?? 0);

/** これまでに置いたどれよりも後の時刻 */
export const placeAfterAll = (doc: Doc, now: number) => after(now, ...doc.items.map(placedAt));

/** その曜日に、自動で選ばれるか */
export const isPickedOn = ({ start, repeat }: ContentInput, day: number) =>
  start === undefined && (repeat?.includes(weekdayOf(day)) ?? false);

/** 項目を書く。`day` を渡すと、その日の曜日にくり返すやりたいことは、選ばれる */
export function addItem(doc: Doc, input: ContentInput, now: number, id: string, day?: number): Doc {
  const createdAt = after(now, doc.items[0]?.createdAt);
  const content: Content = { ...input, at: createdAt };
  if (day !== undefined && isPickedOn(input, day)) {
    const chosen = { day, order: placeAfterAll(doc, now), auto: true };
    content.byRepeat = { at: createdAt, day, chosen };
  }
  if (input.start !== undefined) content.placedAt = placeAfterAll(doc, now);
  return { ...doc, items: [{ id, createdAt, content }, ...doc.items] };
}

/** 最後に変えた時刻 */
export const changedAt = (item: Item) => Math.max(item.content.at, item.today?.at ?? 0);

/** 項目を差し替える。一覧から消えていれば、元の場所に戻す */
function changeItem(
  doc: Doc,
  item: Item,
  change: (current: Item, at: number) => Item,
  now: number,
) {
  const current = doc.items.find((other) => other.id === item.id) ?? item;
  const next = change(current, after(now, changedAt(current), doc.deleted[item.id]));
  return { ...doc, items: sorted([...doc.items.filter((other) => other.id !== item.id), next]) };
}

/** 今日の分を書き換える */
const changeToday = (doc: Doc, item: Item, change: Partial<Today>, now: number) =>
  changeItem(
    doc,
    item,
    (current, at) => ({ ...current, today: { ...todayOf(current), ...change, at } }),
    now,
  );

/**
 * 時刻を決めて予定にすると、今日やることとしての値は消える。同じ編集の中（`item` が編集の前の項目）で
 * やりたいことに戻せば、元に戻る
 */
function keepChoice(current: Item, item: Item, input: ContentInput, at: number): Item {
  if (input.start !== undefined) {
    // 予定をやりたいことに変えて、また戻しただけなら、今日だけ外したことを残す
    const today = isEvent(item) ? current.today : todayOf(current);
    if (!today?.chosen && !current.today?.chosen) return current;
    return { ...current, today: { ...today, ...NOT_CHOSEN, at } };
  }
  const today = isEvent(item) ? undefined : todayOf(item);
  if (!isEvent(current) || !today?.chosen) return current;
  const { chosen, placedAt, manual, done } = today;
  return { ...current, today: { ...current.today, chosen, placedAt, manual, done, at } };
}

/**
 * `item`（編集の前）から `input` に変えたとき、今日の分がどう変わるか。
 * 途中でどう変えても、編集の前と比べて決める。同じ編集の中で、もう決めてあれば、それを使い続ける
 */
function repeatChange(current: Item, item: Item, input: ContentInput, next: Required<ByRepeat>) {
  const { at, day, chosen } = next;
  const [before, now] = [item.content, current.content];
  const [was, is] = [isPickedOn(before, day), isPickedOn(input, day)];
  const known = now.byRepeat?.day === day ? now.byRepeat : undefined;
  if (!was && is) return known?.chosen && isPickedOn(now, day) ? known : { at, day, chosen };
  if (was && !is) return known?.isDropped ? known : { at, day, isDropped: true };
  // 前の日に完了したものが、くり返しを切ったときに、完了に戻らないようにする
  const { done } = current.today ?? {};
  if (before.repeat && !input.repeat && done && done.day < day) return { at, day };
  return before.byRepeat;
}

/**
 * 内容を書き換える。`item` は変える前の項目。時刻も長さも `item` と同じなら、置いた順を変えない。
 * `day` を渡すと、くり返しの変更を、その日の今日の分に反映する。前の内容に戻すときは要らない
 */
export function writeContent(
  doc: Doc,
  item: Item,
  input: ContentInput,
  now: number,
  day?: number,
): Doc {
  const order = placeAfterAll(doc, now);
  const placed = sameTiming(item.content, input) ? item.content.placedAt : order;
  // 決めるのをやめた値を残さない。知らない値は残す
  const cleared = { start: undefined, repeat: undefined, date: undefined };
  const changeContent = (current: Item, at: number): Item => {
    const before = item.content.byRepeat;
    let byRepeat = input.start === undefined ? before : undefined;
    if (day !== undefined && input.start === undefined) {
      const chosen = { day, order, auto: true };
      byRepeat = repeatChange(current, item, input, { at, day, chosen, isDropped: true });
    }
    // 前の変更を置き換えるときは、その結果を今日の分に移しておく
    const today = byRepeat === before ? current.today : followRepeat(current.today, before);
    const kept = keepChoice({ ...current, today }, item, input, at);
    const content = { ...current.content, ...cleared, ...input, placedAt: placed, at, byRepeat };
    return { ...kept, content };
  };
  return changeItem(doc, item, changeContent, now);
}

/** 予定を、その日だけ外す */
export function skipToday(doc: Doc, item: Item, day: number, now: number): Doc {
  return changeItem(
    doc,
    item,
    (current, at) => ({ ...current, today: { ...current.today, skippedOn: day, at } }),
    now,
  );
}

/** 外した予定を、今日に戻す */
export function bringBack(doc: Doc, item: Item, now: number): Doc {
  const placed = placeAfterAll(doc, now);
  return changeItem(
    doc,
    item,
    (current, at) => ({
      ...current,
      today: { ...current.today, skippedOn: undefined, placedAt: placed, at },
    }),
    now,
  );
}

/** 今日やることに選ぶ */
export function choose(doc: Doc, item: Item, day: number, now: number): Doc {
  const placed = placeAfterAll(doc, now);
  const chosen = { day, order: placed };
  const cleared = { ...NOT_CHOSEN, skippedOn: undefined, droppedOn: undefined };
  return changeToday(doc, item, { ...cleared, chosen, placedAt: placed }, now);
}

/** 自分で、今日やることから外す */
export const unchoose = (doc: Doc, items: Item[], day: number, now: number): Doc =>
  items.reduce(
    (current, item) => changeToday(current, item, { ...NOT_CHOSEN, droppedOn: day }, now),
    doc,
  );

/** 始まりを手で決める。選んだのが前の日でも、その日の分として選んだことになる */
export function setStart(doc: Doc, item: Item, day: number, start: number, now: number): Doc {
  const placed = placeAfterAll(doc, now);
  const changeStart = (current: Item, at: number): Item => {
    const today = todayOf(current);
    const chosen = today?.chosen && { ...today.chosen, day };
    return {
      ...current,
      today: { ...today, chosen, manual: { day, start }, placedAt: placed, at },
    };
  };
  return changeItem(doc, item, changeStart, now);
}

/** 手で決めた始まりを、自動に戻す */
export const clearStart = (doc: Doc, item: Item, now: number): Doc =>
  changeToday(doc, item, { manual: undefined, placedAt: placeAfterAll(doc, now) }, now);

/** 完了にする。undefined なら、取り消す */
export const setDone = (doc: Doc, item: Item, done: DayTime | undefined, now: number): Doc =>
  changeToday(doc, item, { done }, now);

/** 今日の分を、`item` のときの内容に戻す */
export function restoreToday(doc: Doc, item: Item, now: number): Doc {
  return changeItem(
    doc,
    item,
    (current, at) => ({ ...current, today: { ...todayOf(item), at } }),
    now,
  );
}

export function deleteItem(doc: Doc, id: string, now: number): Doc {
  const item = doc.items.find((other) => other.id === id);
  if (!item) return doc;
  return {
    ...doc,
    items: doc.items.filter((other) => other !== item),
    deleted: { ...doc.deleted, [id]: after(now, changedAt(item)) },
  };
}

const DEFAULT_DAY: Span = { start: 8 * 60, end: 22 * 60 };

/** 使える時間 */
export const dayWindow = (doc: Doc): Span => doc.day ?? DEFAULT_DAY;

export function setDayWindow(doc: Doc, start: number, end: number, now: number): Doc {
  return { ...doc, day: { ...doc.day, start, end, at: after(now, doc.day?.at) } };
}

/** その日の予定を確定する。undefined なら、解除する */
export const setLock = (doc: Doc, day: number | undefined, now: number): Doc => ({
  ...doc,
  lock: { ...doc.lock, day, at: after(now, doc.lock?.at) },
});

export const isLockedOn = (doc: Doc, day: number) => doc.lock?.day === day;

/** 操作（`before` から `result`）で変えた確定を、前に戻す。その後に別のタブが変えていれば、残す */
export function restoreLock(doc: Doc, before: Doc, result: Doc, now: number): Doc {
  const isChanged = before.lock?.at !== result.lock?.at && doc.lock?.at === result.lock?.at;
  return isChanged ? setLock(doc, before.lock?.day, now) : doc;
}

export type EventContent = Content & { start: number };
export type Event = Item & { content: EventContent };

export const isEvent = (item: Item): item is Event => item.content.start !== undefined;

export const spanOf = ({ content }: Event): Span => ({
  start: content.start,
  end: content.start + content.minutes,
});

/** 今日やることに選んだ、やりたいこと */
export type Task = Item & { today: Today & { chosen: Chosen } };

/** 今日やることに選んでいるか。`itemOn` で求めた項目を渡す */
export const isTask = (item: Item): item is Task =>
  !isEvent(item) && item.today?.chosen !== undefined;

/** その日の、今日やること。前の日に完了したものは入らない */
export const tasksOf = (items: Item[], day: number): Task[] =>
  items
    .map((item) => itemOn(item, day))
    .filter(isTask)
    .filter(({ today }) => !today.done || today.done.day >= day);

/**
 * 書きかけの名前を含む、完了していないやりたいこと。2文字以上のときだけ、2件まで。
 * 同じ名前、その言葉で始まる名前、含む名前の順に選ぶ。同じなら新しい順。`itemOn` で求めた項目を渡す
 */
export function findWritten(items: Item[], name: string): Item[] {
  const part = normalize(name);
  if ([...part].length < 2) return [];
  const names = items
    .filter((item) => !isEvent(item) && !item.today?.done)
    .map((item) => ({ item, name: normalize(item.content.name) }))
    .filter(({ name }) => name.includes(part));
  const rank = ({ name }: { name: string }) => (name === part ? 0 : name.startsWith(part) ? 1 : 2);
  return names
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 2)
    .map(({ item }) => item);
}

/** 重なったとき、先のものを左に出す順 */
export const byPlaced = (a: Item, b: Item) =>
  placedAt(a) - placedAt(b) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

/** 曜日か日付が、その日にあたるか */
export const occursOn = ({ content }: Event, day: number) =>
  content.repeat ? content.repeat.includes(weekdayOf(day)) : content.date === day;

/**
 * くり返さない予定に、日付を付ける。書いたときと、時刻かくり返しを変えたときは、その日の予定になる。
 * `before` は変える前の内容
 */
export function withDate(input: ContentInput, day: number, before?: ContentInput): ContentInput {
  if (input.start === undefined || input.repeat) return input;
  const isKept = before && !before.repeat && sameTiming(before, input);
  return { ...input, date: (isKept ? before.date : undefined) ?? day };
}

/** その日の時間割に出す予定。置いた順に並ぶ */
export function eventsOn(items: Item[], day: number): Event[] {
  return items
    .filter(isEvent)
    .filter((event) => occursOn(event, day) && event.today?.skippedOn !== day)
    .sort(byPlaced);
}

/** 値の順番によらず、同じ内容なら同じ文字にする */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );

export const sameDoc = (a: Doc, b: Doc) => canonical(a) === canonical(b);

/** 後の変更を選ぶ。一度も変えていないほうは負ける */
function newer<T extends { at: number }>(a: T, b: T | undefined): T;
function newer<T extends { at: number }>(a: T | undefined, b: T | undefined): T | undefined;
function newer<T extends { at: number }>(a: T | undefined, b: T | undefined): T | undefined {
  if (!a || !b) return a ?? b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  // 同じ時刻なら、どちらの端末で比べても同じほうを選ぶ
  return canonical(a) > canonical(b) ? a : b;
}

/** 新しい日のもの、後の確定（解除）の後に置いたもの、後に置いたもの、の順に選ぶ */
function newerSlot(a: Slot | undefined, b: Slot | undefined): Slot | undefined {
  if (!a || !b) return a ?? b;
  if (a.day !== b.day) return a.day > b.day ? a : b;
  const [lockA, lockB] = [a.lockAt ?? 0, b.lockAt ?? 0];
  if (lockA !== lockB) return lockA > lockB ? a : b;
  return newer(a, b);
}

/** 新しい日のものを選ぶ。同じ日なら、どちらかで案内を出すと決めていれば、出す */
function mergeOpened(a: Opened | undefined, b: Opened | undefined): Opened | undefined {
  if (!a || !b) return a ?? b;
  if (a.day !== b.day) return a.day > b.day ? a : b;
  return { ...a, ...b, isNew: a.isNew || b.isNew };
}

function mergeItem(a: Item, b: Item): Item {
  const merged: Item = {
    ...a,
    ...b,
    content: newer(a.content, b.content),
    today: newer(a.today, b.today),
    slot: newerSlot(a.slot, b.slot),
  };
  if (a.spent !== undefined && b.spent !== undefined) merged.spent = Math.max(a.spent, b.spent);
  return merged;
}

/** 別のタブや端末の内容と合わせる。順番を入れ替えても、くり返しても、結果は同じ */
export function mergeDocs(a: Doc, b: Doc): Doc {
  const deleted = { ...a.deleted };
  for (const [id, at] of Object.entries(b.deleted)) deleted[id] = Math.max(at, deleted[id] ?? at);

  const items = new Map(a.items.map((item) => [item.id, item]));
  for (const item of b.items) {
    const mine = items.get(item.id);
    items.set(item.id, mine ? mergeItem(mine, item) : item);
  }
  const alive = [...items.values()].filter((item) => changedAt(item) > (deleted[item.id] ?? -1));
  return {
    ...a,
    ...b,
    items: sorted(alive),
    deleted,
    day: newer(a.day, b.day),
    lock: newer(a.lock, b.lock),
    reset: newer(a.reset, b.reset),
    opened: mergeOpened(a.opened, b.opened),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number => Number.isFinite(value);
const isMissingOrNumber = (value: unknown) => value === undefined || isNumber(value);

const isRepeat = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) &&
    value.every((weekday) => Number.isInteger(weekday) && weekday >= 0 && weekday <= 6));

const isMissingOrBoolean = (value: unknown) => value === undefined || typeof value === 'boolean';

const isChosen = (value: unknown): value is Chosen =>
  isRecord(value) && isNumber(value.day) && isNumber(value.order) && isMissingOrBoolean(value.auto);

const isByRepeat = (value: unknown): value is ByRepeat =>
  isRecord(value) &&
  isNumber(value.at) &&
  isNumber(value.day) &&
  (value.chosen === undefined || isChosen(value.chosen)) &&
  isMissingOrBoolean(value.isDropped);

function isContent(value: unknown): value is Content {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.at) &&
    typeof value.name === 'string' &&
    isNumber(value.minutes) &&
    typeof value.estimated === 'boolean' &&
    isMissingOrNumber(value.start) &&
    isRepeat(value.repeat) &&
    isMissingOrNumber(value.date) &&
    isMissingOrNumber(value.placedAt) &&
    (value.byRepeat === undefined || isByRepeat(value.byRepeat))
  );
}

const isMissingOrDayTime = (value: unknown) =>
  value === undefined || (isRecord(value) && isNumber(value.day) && isNumber(value.start));

const isToday = (value: unknown): value is Today =>
  isRecord(value) &&
  isNumber(value.at) &&
  isMissingOrNumber(value.skippedOn) &&
  isMissingOrNumber(value.droppedOn) &&
  isMissingOrNumber(value.placedAt) &&
  (value.chosen === undefined || isChosen(value.chosen)) &&
  isMissingOrDayTime(value.manual) &&
  isMissingOrDayTime(value.done);

const isSlot = (value: unknown): value is Slot =>
  isRecord(value) &&
  isNumber(value.at) &&
  isNumber(value.placedAt) &&
  isNumber(value.day) &&
  (value.start === null || isNumber(value.start)) &&
  isMissingOrNumber(value.lockAt);

const isDayWindow = (value: unknown): value is DayWindow =>
  isRecord(value) &&
  isNumber(value.at) &&
  isNumber(value.start) &&
  isNumber(value.end) &&
  value.start < value.end;

/** 確定と、リセット */
const isLockOrReset = (value: unknown): value is Lock | Reset =>
  isRecord(value) && isNumber(value.at) && isMissingOrNumber(value.day);

const isOpened = (value: unknown): value is Opened =>
  isRecord(value) && isNumber(value.day) && typeof value.isNew === 'boolean';

const isItem = (value: unknown): value is Item =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  isNumber(value.createdAt) &&
  isContent(value.content) &&
  (value.today === undefined || isToday(value.today)) &&
  (value.slot === undefined || isSlot(value.slot)) &&
  isMissingOrNumber(value.spent);

/** 保存した文字を内容に戻す。読めなければ null */
export function parseDoc(text: string): Doc | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const readable =
    isRecord(value) &&
    value.version === EMPTY_DOC.version &&
    Array.isArray(value.items) &&
    value.items.every(isItem) &&
    isRecord(value.deleted) &&
    Object.values(value.deleted).every(isNumber) &&
    (value.day === undefined || isDayWindow(value.day)) &&
    (value.lock === undefined || isLockOrReset(value.lock)) &&
    (value.reset === undefined || isLockOrReset(value.reset)) &&
    (value.opened === undefined || isOpened(value.opened));
  return readable ? (value as unknown as Doc) : null;
}
