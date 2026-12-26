import { weekdayOf } from './days';
import { normalize } from './readText';
import type { Span } from './schedule';

/*
 * 保存と共有の形。
 *
 * - 項目の値は、一緒に変わるもの同士をまとめ、まとまりごとに変えた時刻（at）を持つ。
 *   合わせるときは、まとまりごとに後の変更を残す。「書いた内容」（content）と
 *   「今日の分」（today）、全体で1つの「使える時間」（day）がある。
 * - 自動で置いた時刻（slot）は、変更として数えない。ほかの値から計算し直せるので、
 *   共有のときに送るきっかけにしない。どの選び方に対して置いたか（slot.placedAt）を
 *   持ち、選び直したり並べ直したりすると使えなくなる。合わせた後は `settle` で
 *   置き直す。どの端末でも同じ結果になるので、書き直し合いは続かない。
 * - 一度も変えていない today と day は、値を持たない。合わせると必ず負ける。
 * - 重なったときの左右に使う「置いた時刻」（placedAt）は、置いたと数える変更と同じ
 *   まとまりに入れる。その変更を元に戻すと、一緒に戻る。
 * - 削除は、番号と時刻だけを deleted に残す。項目がその後に変わっていれば、項目が勝つ。
 * - 知らない値は消さない。値を足すだけなら version は上げない。上げるのは、
 *   前の版のアプリに読ませてはいけないときだけ。
 */

export interface ContentInput {
  name: string;
  minutes: number;
  /** 時間を書かなかった。30分として扱い、「仮」と出す */
  estimated: boolean;
  /** はじまりの時刻。0:00 からの分。あれば「予定」、なければ「やりたいこと」 */
  start?: number;
  /** くり返す曜日。月曜が0で、小さい順 */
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
}

export interface Today {
  at: number;
  /** 今日だけ外した日 */
  skippedOn?: number;
  /** 選んだ時刻。予定なら、外したのを戻した時刻 */
  placedAt?: number;
  /** 今日やることに選んでいる */
  chosen?: Chosen;
}

export interface Chosen {
  /** 選んだ日 */
  day: number;
  /** 選んだ順。小さいほうから先に置く */
  order: number;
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
}

export interface Item {
  /** 端末が違っても重ならない番号 */
  id: string;
  /** 書いた時刻。一覧の並び順に使い、後から変えない */
  createdAt: number;
  content: Content;
  today?: Today;
  slot?: Slot;
}

export interface DayWindow extends Span {
  at: number;
}

export interface Doc {
  version: 1;
  /** 新しく書いたものから順に並ぶ */
  items: Item[];
  /** 削除した項目の番号と、削除した時刻 */
  deleted: Record<string, number>;
  /** 使える時間 */
  day?: DayWindow;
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

const sorted = (items: Item[]) =>
  [...items].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));

/** 重なったとき、後のものほど右に出す */
const placedAt = ({ createdAt, content, today }: Item) =>
  Math.max(content.placedAt ?? createdAt, today?.placedAt ?? 0);

/** これまでに置いたどれよりも後の時刻 */
const placeAfterAll = (doc: Doc, now: number) => after(now, ...doc.items.map(placedAt));

export function addItem(doc: Doc, input: ContentInput, now: number, id: string): Doc {
  const createdAt = after(now, doc.items[0]?.createdAt);
  const content: Content = { ...input, at: createdAt };
  if (input.start !== undefined) content.placedAt = placeAfterAll(doc, now);
  return { ...doc, items: [{ id, createdAt, content }, ...doc.items] };
}

/** 最後に変えた時刻 */
const changedAt = (item: Item) => Math.max(item.content.at, item.today?.at ?? 0);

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

/**
 * 時刻を決めて予定にすると、選んだことは消える。同じ編集の中（`item` が編集の前の項目）で
 * やりたいことに戻せば、元に戻る
 */
function keepChoice(current: Item, item: Item, input: ContentInput, at: number): Item {
  const { today } = current;
  if (input.start !== undefined)
    return today?.chosen ? { ...current, today: { ...today, chosen: undefined, at } } : current;
  if (!isEvent(current) || !isTask(item)) return current;
  const { chosen, placedAt } = item.today;
  return { ...current, today: { ...today, chosen, placedAt, at } };
}

/** 内容を書き換える。`item` は変える前の項目。時刻も長さも `item` と同じなら、置いた順を変えない */
export function writeContent(doc: Doc, item: Item, input: ContentInput, now: number): Doc {
  const placed = sameTiming(item.content, input) ? item.content.placedAt : placeAfterAll(doc, now);
  // 決めるのをやめた値を残さない。知らない値は残す
  const cleared = { start: undefined, repeat: undefined, date: undefined };
  return changeItem(
    doc,
    item,
    (current, at) => ({
      ...keepChoice(current, item, input, at),
      content: { ...current.content, ...cleared, ...input, placedAt: placed, at },
    }),
    now,
  );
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
  return changeItem(
    doc,
    item,
    (current, at) => ({
      ...current,
      today: { ...current.today, skippedOn: undefined, chosen, placedAt: placed, at },
    }),
    now,
  );
}

/** 今日やることから外す */
export const unchoose = (doc: Doc, items: Item[], now: number): Doc =>
  items.reduce(
    (current, item) =>
      changeItem(
        current,
        item,
        (current, at) => ({ ...current, today: { ...current.today, chosen: undefined, at } }),
        now,
      ),
    doc,
  );

/** 今日の分を、`item` のときの内容に戻す */
export function restoreToday(doc: Doc, item: Item, now: number): Doc {
  return changeItem(
    doc,
    item,
    (current, at) => ({ ...current, today: { ...item.today, at } }),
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

export type EventContent = Content & { start: number };
export type Event = Item & { content: EventContent };

export const isEvent = (item: Item): item is Event => item.content.start !== undefined;

export const spanOf = ({ content }: Event): Span => ({
  start: content.start,
  end: content.start + content.minutes,
});

/** 今日やることに選んだ、やりたいこと */
export type Task = Item & { today: Today & { chosen: Chosen } };

export const isTask = (item: Item): item is Task =>
  !isEvent(item) && item.today?.chosen !== undefined;

/** 書きかけの名前を含む、やりたいこと。2文字以上のときだけ、2件まで */
export function findWritten(items: Item[], name: string): Item[] {
  const part = normalize(name);
  if ([...part].length < 2) return [];
  return items
    .filter((item) => !isEvent(item) && normalize(item.content.name).includes(part))
    .slice(0, 2);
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

const mergeItem = (a: Item, b: Item): Item => ({
  ...a,
  ...b,
  content: newer(a.content, b.content),
  today: newer(a.today, b.today),
  slot: newer(a.slot, b.slot),
});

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
  return { ...a, ...b, items: sorted(alive), deleted, day: newer(a.day, b.day) };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number => Number.isFinite(value);
const isMissingOrNumber = (value: unknown) => value === undefined || isNumber(value);

const isRepeat = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) &&
    value.every((weekday) => Number.isInteger(weekday) && weekday >= 0 && weekday <= 6));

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
    isMissingOrNumber(value.placedAt)
  );
}

const isChosen = (value: unknown): value is Chosen =>
  isRecord(value) && isNumber(value.day) && isNumber(value.order);

const isToday = (value: unknown): value is Today =>
  isRecord(value) &&
  isNumber(value.at) &&
  isMissingOrNumber(value.skippedOn) &&
  isMissingOrNumber(value.placedAt) &&
  (value.chosen === undefined || isChosen(value.chosen));

const isSlot = (value: unknown): value is Slot =>
  isRecord(value) &&
  isNumber(value.at) &&
  isNumber(value.placedAt) &&
  isNumber(value.day) &&
  (value.start === null || isNumber(value.start));

const isDayWindow = (value: unknown): value is DayWindow =>
  isRecord(value) &&
  isNumber(value.at) &&
  isNumber(value.start) &&
  isNumber(value.end) &&
  value.start < value.end;

const isItem = (value: unknown): value is Item =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  isNumber(value.createdAt) &&
  isContent(value.content) &&
  (value.today === undefined || isToday(value.today)) &&
  (value.slot === undefined || isSlot(value.slot));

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
    (value.day === undefined || isDayWindow(value.day));
  return readable ? (value as unknown as Doc) : null;
}
