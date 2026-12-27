import {
  after,
  changedAt,
  type Doc,
  isEvent,
  isLockedOn,
  isPickedOn,
  isTask,
  type Item,
  itemOn,
  NOT_CHOSEN,
  occursOn,
  placeAfterAll,
  restoreLock,
  setLock,
  sorted,
  type Today,
  todayOf,
} from './items';

/*
 * リセットと、新しい日の案内。
 *
 * - 案内を出すかは、日付が変わって初めて開いたときに決めて、残しておく（doc.opened）。
 *   残っているものを手で片付けても、開き直しても、変わらないようにするため。
 * - 案内が出ている間のリセットが「最初のリセット」。日付が変わった後に変えたものを残す。
 *   古い内容を持った端末が後から押しても、ほかの端末の変更に勝たないように、変えた時刻には
 *   「いま」ではなく、変える前の値のすぐ後を使う。消すときも同じ。その値を知らずに変えたものは、
 *   どれもそれより後なので、残る。元に戻すときも、同じ考え方で書く。
 * - リセットした日には、前の日の変更が別の端末から後で届いても、同じように片付ける（`startDay`）。
 */

/** 前の内容のすぐ後の時刻。その内容を見ていない変更には、必ず負ける */
const justAfter = (item: Item) => after(0, item.today?.at, item.content.byRepeat?.at);

const isPast = (item: Item, day: number) =>
  isEvent(item) &&
  !item.content.repeat &&
  item.content.date !== undefined &&
  item.content.date < day;

/** その日になってから、選んだか、外したか、時刻を決めたか、（くり返すものを）完了にした */
function isChangedOn({ content, today }: Item, day: number): boolean {
  const { chosen, droppedOn, done } = today ?? {};
  const days = [chosen?.day, droppedOn, content.repeat && done?.day];
  return days.some((changed) => changed !== undefined && changed >= day);
}

/** 前の日から残っているもの。`itemOn` で求めた項目を渡す */
const isLeftover = (item: Item, day: number) =>
  isEvent(item) ? isPast(item, day) : isTask(item) && !isChangedOn(item, day);

const viewsOf = ({ items }: Doc, day: number) => items.map((item) => itemOn(item, day));

const hasResetOn = ({ reset }: Doc, day: number) => (reset?.day ?? -1) >= day;

/** 新しい日の案内を出すか。出している間のリセットが、その日の最初のリセットになる */
export const isNewDay = (doc: Doc, day: number) =>
  doc.opened?.day === day && doc.opened.isNew && !hasResetOn(doc, day);

/** 「リセット」で片付けるものがあるか */
export const canReset = (doc: Doc, day: number) =>
  isNewDay(doc, day) || viewsOf(doc, day).some((item) => isTask(item) || isPast(item, day));

/** リセットの後に選ばれている、その日の曜日のくり返すやりたいことの数 */
export function repeatCount(doc: Doc, day: number): number {
  const isFirst = isNewDay(doc, day);
  return doc.items.filter(
    (item) => isPickedOn(item.content, day) && !(isFirst && todayOf(item)?.droppedOn === day),
  ).length;
}

/** その日の案内を出すかを決める。もう決めてあれば、前の日のものが後から届いたときだけ変える */
function decide(doc: Doc, day: number): Doc {
  const { opened } = doc;
  if (opened && opened.day > day) return doc;
  const isDecided = opened?.day === day;
  if (isDecided && (opened.isNew || hasResetOn(doc, day))) return doc;
  const isNew =
    viewsOf(doc, day).some((item) => isLeftover(item, day)) ||
    (!isDecided && doc.items.some(({ content }) => isPickedOn(content, day)));
  return isDecided && !isNew ? doc : { ...doc, opened: { ...opened, day, isNew } };
}

type Write = (item: Item, change: Partial<Today>) => Item;

/** 今日の分を空にし、その日の曜日にくり返すものなら、選ぶ。変わらなければ、同じ項目を返す */
function clear(item: Item, day: number, nextOrder: () => number, write: Write): Item {
  if (isPickedOn(item.content, day)) {
    const order = nextOrder();
    const chosen = { day, order, auto: true };
    return write(item, { ...NOT_CHOSEN, droppedOn: undefined, chosen, placedAt: order });
  }
  return isTask(itemOn(item, day)) ? write(item, NOT_CHOSEN) : item;
}

/** リセットの後も残すもの。完了を取り消しても残るように、完了にした日に選んだことにする */
function keep(item: Item, day: number, write: Write): Item {
  const { chosen, done } = itemOn(item, day).today ?? {};
  const isFinishedLater = chosen && done && chosen.day < day && done.day >= day;
  return isFinishedLater ? write(item, { chosen: { ...chosen, day } }) : item;
}

const writeAt =
  (atOf: (item: Item) => number): Write =>
  (item, change) => ({ ...item, today: { ...todayOf(item), ...change, at: atOf(item) } });

/** 選んだ順。これまでのどれよりも後にする */
function orderAfter(doc: Doc, now: number): () => number {
  let order = placeAfterAll(doc, now);
  return () => order++;
}

/**
 * もうリセットした日に、別の端末から前の日の変更が届いていたら、片付ける。
 * 完了したものは、消さずに残す。別の端末が、リセットを知らずに直したものかもしれないため
 */
function catchUp(doc: Doc, day: number, now: number): Doc {
  if (doc.reset?.day !== day || doc.opened?.day !== day) return doc;
  const nextOrder = orderAfter(doc, now);
  const write = writeAt(justAfter);
  const items = doc.items.map((item) => {
    const view = itemOn(item, day);
    if (isEvent(item)) return item;
    if (isChangedOn(view, day) || view.today?.done) return keep(item, day, write);
    return clear(item, day, nextOrder, write);
  });
  return items.some((item, i) => item !== doc.items[i]) ? { ...doc, items } : doc;
}

/**
 * その日に開いたときと、何かを変える前にすること。変わらなければ、同じ `doc` を返す。
 * 初めて使う日に案内を出さないように、最初の項目を書く前にも呼ぶ
 */
export const startDay = (doc: Doc, day: number, now: number): Doc =>
  catchUp(decide(doc, day), day, now);

/** 「今日をリセット」。先に `startDay` を済ませておく */
export function resetDay(doc: Doc, day: number, now: number): Doc {
  const isFirst = isNewDay(doc, day);
  const nextOrder = orderAfter(doc, now);
  const write = writeAt((item) => (isFirst ? justAfter(item) : after(now, justAfter(item))));
  const deleted = { ...doc.deleted };
  const items: Item[] = [];
  for (const item of doc.items) {
    const view = itemOn(item, day);
    const isKept = isFirst && isChangedOn(view, day);
    const isFinished = !isEvent(item) && !item.content.repeat && view.today?.done !== undefined;
    if (isPast(item, day) || (isFinished && !isKept)) {
      // 最後に変えた時刻のままにすると、この後に直したものが、消えずに残る
      deleted[item.id] = isFirst ? changedAt(item) : after(now, changedAt(item));
    } else if (isEvent(item)) {
      const isBack = !isFirst && occursOn(item, day) && item.today?.skippedOn === day;
      items.push(isBack ? write(item, { skippedOn: undefined, placedAt: nextOrder() }) : item);
    } else {
      items.push(isKept ? keep(item, day, write) : clear(item, day, nextOrder, write));
    }
  }
  const reset = { ...doc.reset, day, at: after(now, doc.reset?.at) };
  const result = { ...doc, items, deleted, reset };
  return isLockedOn(doc, day) ? setLock(result, undefined, isFirst ? 0 : now) : result;
}

/**
 * リセット（`before` から `result`）を、前に戻す。その後に別のタブが変えたものは、そのままにする。
 * 自動で置いた時刻は、この後に `restoreSlots` で戻す
 */
export function undoReset(doc: Doc, before: Doc, result: Doc): Doc {
  const byId = ({ items }: Doc) => new Map(items.map((item) => [item.id, item]));
  const [items, wereReset] = [byId(doc), byId(result)];
  for (const item of before.items) {
    const current = items.get(item.id);
    const written = wereReset.get(item.id);
    if (!current && !written) {
      const at = after(0, changedAt(item), doc.deleted[item.id]);
      items.set(item.id, { ...item, content: { ...item.content, at } });
    } else if (current && written && written.today?.at !== item.today?.at) {
      if (current.today?.at !== written.today?.at) continue;
      items.set(item.id, { ...current, today: { ...todayOf(item), at: justAfter(current) } });
    }
  }
  const { reset } = doc;
  const isLast = reset !== undefined && reset.at === result.reset?.at;
  const restored: Doc = {
    ...doc,
    items: sorted([...items.values()]),
    reset: isLast ? { ...reset, day: before.reset?.day, at: after(0, reset.at) } : reset,
  };
  return restoreLock(restored, before, result, 0);
}
