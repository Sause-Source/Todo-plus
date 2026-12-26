import {
  addItem,
  choose,
  type ContentInput,
  type Doc,
  EMPTY_DOC,
  type Item,
  setLock,
  setStart,
} from '../../src/todo/items';
import { arrange, complete, makePlan, moveToFree } from '../../src/todo/plan';

/** 2026年6月10日の水曜の番号 */
export const WEDNESDAY = 20614;
export const at = (hours: number, minutes = 0) => hours * 60 + minutes;

/** 変えた時刻。呼ぶたびに進む */
let stamp = 1000;
export const nextStamp = () => (stamp += 1);

export const itemNamed = (doc: Doc, name: string): Item => {
  const item = doc.items.find((other) => other.content.name === name);
  if (!item) throw new Error(`${name} がない`);
  return item;
};

/** 項目を書く。番号は名前と同じにする */
export const write = (doc: Doc, name: string, minutes: number, extra: Partial<ContentInput> = {}) =>
  addItem(doc, { name, minutes, estimated: false, ...extra }, nextStamp(), name);

/** 今日だけの予定を書く */
export const writeEvent = (
  doc: Doc,
  name: string,
  start: number,
  end: number,
  day = WEDNESDAY,
): Doc => write(doc, name, end - start, { start, date: day });

/** 画面の操作と同じように、変えてから並べ直す */
export const operate = (
  doc: Doc,
  now: number,
  change: (doc: Doc) => Doc = (same) => same,
  day = WEDNESDAY,
) => arrange(change(doc), day, now, nextStamp());

export const chooseNamed = (doc: Doc, name: string, now: number, day = WEDNESDAY) =>
  operate(doc, now, (d) => choose(d, itemNamed(d, name), day, nextStamp()), day);

/** 手で動かす */
export const moveNamed = (doc: Doc, name: string, start: number, now: number) =>
  operate(doc, now, (d) => setStart(d, itemNamed(d, name), WEDNESDAY, start, nextStamp()));

export const completeNamed = (doc: Doc, name: string, now: number) =>
  operate(doc, now, (d) => complete(d, itemNamed(d, name), WEDNESDAY, now, nextStamp()));

/** 予定を確定する、または解除する */
export const lock = (doc: Doc, now: number, isLocked = true) =>
  operate(doc, now, (d) => setLock(d, isLocked ? WEDNESDAY : undefined, nextStamp()));

/** 「空きに移す」 */
export const moveAllToFree = (doc: Doc, now: number) =>
  operate(doc, now, (d) => moveToFree(d, WEDNESDAY, now, nextStamp()));

/** 「配置の決まり」の例の予定 */
export const EXAMPLE_EVENTS = [
  ['打ち合わせ', at(10), at(11)],
  ['昼食', at(12), at(13)],
  ['荷物の受け取り', at(15), at(15, 30)],
] as const;

export const withExampleEvents = () =>
  EXAMPLE_EVENTS.reduce<Doc>(
    (doc, [name, start, end]) => writeEvent(doc, name, start, end),
    EMPTY_DOC,
  );

/** 名前と時間を書いて、順に選ぶ */
export const chooseAll = (doc: Doc, tasks: Record<string, number>, now: number, day = WEDNESDAY) =>
  Object.entries(tasks).reduce(
    (current, [name, minutes]) => chooseNamed(write(current, name, minutes), name, now, day),
    doc,
  );

/** 選んだものの始まり */
export const startsOf = (doc: Doc, now: number, day = WEDNESDAY) =>
  Object.fromEntries(
    makePlan(doc, day, now).tasks.map(({ item, start }) => [item.content.name, start]),
  );

/** でたらめな値。同じ種なら、いつも同じ順に出る */
export function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  return {
    /** from 以上 to 以下 */
    int: (from: number, to: number) => from + Math.floor(next() * (to - from + 1)),
    pick: <T>(values: readonly T[]): T => values[Math.floor(next() * values.length)] as T,
  };
}
