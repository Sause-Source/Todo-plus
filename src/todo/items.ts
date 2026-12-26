/*
 * 保存と共有の形。
 *
 * - 項目の値は、一緒に変わるもの同士をまとめ、まとまりごとに変えた時刻（at）を持つ。
 *   合わせるときは、まとまりごとに後の変更を残す。いまは「書いた内容」（content）だけ。
 *   「今日の分」は、content と並べて today: { at, … } を足す。自動で置いた時刻は
 *   変更として数えないので、at を持つまとまりの外に置く。
 * - 削除は、番号と時刻だけを deleted に残す。項目がその後に変わっていれば、項目が勝つ。
 * - 知らない値は消さない。値を足すだけなら version は上げない。上げるのは、
 *   前の版のアプリに読ませてはいけないときだけ。
 */

export interface ContentInput {
  name: string;
  minutes: number;
  /** 時間を書かなかった。30分として扱い、「仮」と出す */
  estimated: boolean;
}

export const sameInput = (a: ContentInput, b: ContentInput) =>
  a.name === b.name && a.minutes === b.minutes && a.estimated === b.estimated;

export interface Content extends ContentInput {
  at: number;
}

export interface Item {
  /** 端末が違っても重ならない番号 */
  id: string;
  /** 書いた時刻。一覧の並び順に使い、後から変えない */
  createdAt: number;
  content: Content;
}

export interface Doc {
  version: 1;
  /** 新しく書いたものから順に並ぶ */
  items: Item[];
  /** 削除した項目の番号と、削除した時刻 */
  deleted: Record<string, number>;
}

export const EMPTY_DOC: Doc = { version: 1, items: [], deleted: {} };

export function newId(): string {
  // randomUUID は https でないと使えず、開発中にスマホで開けなくなる
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 端末の時計が戻っていても、前の変更より後の時刻にする */
const after = (now: number, ...earlier: (number | undefined)[]) =>
  Math.max(now, ...earlier.map((at) => (at ?? -1) + 1));

const sorted = (items: Item[]) =>
  [...items].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1));

export function addItem(doc: Doc, input: ContentInput, now: number, id: string): Doc {
  const createdAt = after(now, doc.items[0]?.createdAt);
  return {
    ...doc,
    items: [{ id, createdAt, content: { ...input, at: createdAt } }, ...doc.items],
  };
}

/** 内容を書き換える。一覧から消えていれば、元の場所に戻す */
export function writeContent(doc: Doc, item: Item, input: ContentInput, now: number): Doc {
  const current = doc.items.find((other) => other.id === item.id) ?? item;
  const at = after(now, current.content.at, doc.deleted[item.id]);
  const next = { ...current, content: { ...current.content, ...input, at } };
  return { ...doc, items: sorted([...doc.items.filter((other) => other.id !== item.id), next]) };
}

export function deleteItem(doc: Doc, id: string, now: number): Doc {
  const item = doc.items.find((other) => other.id === id);
  if (!item) return doc;
  return {
    ...doc,
    items: doc.items.filter((other) => other !== item),
    deleted: { ...doc.deleted, [id]: after(now, item.content.at) },
  };
}

/** 値の順番によらず、同じ内容なら同じ文字にする */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );

export const sameDoc = (a: Doc, b: Doc) => canonical(a) === canonical(b);

function newer(a: Content, b: Content): Content {
  if (a.at !== b.at) return a.at > b.at ? a : b;
  // 同じ時刻なら、どちらの端末で比べても同じほうを選ぶ
  return canonical(a) > canonical(b) ? a : b;
}

/** 別のタブや端末の内容と合わせる。順番を入れ替えても、くり返しても、結果は同じ */
export function mergeDocs(a: Doc, b: Doc): Doc {
  const deleted = { ...a.deleted };
  for (const [id, at] of Object.entries(b.deleted)) deleted[id] = Math.max(at, deleted[id] ?? at);

  const items = new Map(a.items.map((item) => [item.id, item]));
  for (const item of b.items) {
    const mine = items.get(item.id);
    items.set(
      item.id,
      mine ? { ...mine, ...item, content: newer(mine.content, item.content) } : item,
    );
  }
  const alive = [...items.values()].filter((item) => item.content.at > (deleted[item.id] ?? -1));
  return { ...a, ...b, items: sorted(alive), deleted };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isItem(value: unknown): value is Item {
  if (!isRecord(value) || !isRecord(value.content)) return false;
  const { at, name, minutes, estimated } = value.content;
  return (
    typeof value.id === 'string' &&
    Number.isFinite(value.createdAt) &&
    Number.isFinite(at) &&
    typeof name === 'string' &&
    Number.isFinite(minutes) &&
    typeof estimated === 'boolean'
  );
}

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
    Object.values(value.deleted).every(Number.isFinite);
  return readable ? (value as unknown as Doc) : null;
}
