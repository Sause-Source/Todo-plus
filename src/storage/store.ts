import { type Doc, EMPTY_DOC, mergeDocs, parseDoc, sameDoc } from '../todo/items';

export const STORAGE_KEY = 'todo-plus';
const BACKUP_PREFIX = `${STORAGE_KEY}:unreadable:`;

/** 知らせが要る問題。save-failed は保存できない、unreadable は保存した内容を読めない */
export type Problem = 'save-failed' | 'unreadable';

export interface StoreState {
  doc: Doc;
  problem: Problem | null;
}

export interface Store {
  getState: () => StoreState;
  subscribe: (listener: () => void) => () => void;
  /** 内容を変えて保存する。別のタブが先に保存していれば、それを取り込んでから変える */
  change: (update: (doc: Doc) => Doc) => void;
  /** 別のタブの変更を取り込み、保存できていない分があれば保存する */
  sync: () => void;
}

/** 読めない内容を、別の名前で残す。残せなければ例外になる */
function backUp(storage: Storage, text: string) {
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(BACKUP_PREFIX) && storage.getItem(key) === text) return;
  }
  storage.setItem(BACKUP_PREFIX + new Date().toISOString(), text);
}

/**
 * 保存した内容と合わせてから書く。別のタブが先に書いていても、その変更を消さない。
 * 読めない内容があれば、控えを残せたときだけ、その上に書く。
 */
function save(storage: Storage, state: StoreState, changed: boolean): StoreState {
  const { doc, problem } = state;
  const text = storage.getItem(STORAGE_KEY);
  const stored = text === null ? null : parseDoc(text);

  if (text !== null && !stored) {
    if (sameDoc(doc, EMPTY_DOC)) {
      try {
        backUp(storage, text);
      } catch {
        // 元の内容はそのまま残っている。上に書く前に、もう一度控えを残す
      }
      return { doc, problem: 'unreadable' };
    }
    // 保存していない変更がなければ、触らない
    if (!changed && problem !== 'save-failed') return state;
    backUp(storage, text);
  }

  const merged = mergeDocs(doc, stored ?? EMPTY_DOC);
  if (!sameDoc(merged, stored ?? EMPTY_DOC)) storage.setItem(STORAGE_KEY, JSON.stringify(merged));
  return { doc: merged, problem: null };
}

/** `openStorage` は、保存が使えないブラウザでは例外になる */
export function createStore(openStorage: () => Storage): Store {
  const listeners = new Set<() => void>();

  const saved = (from: StoreState, changed: boolean): StoreState => {
    try {
      return save(openStorage(), from, changed);
    } catch {
      return { doc: from.doc, problem: 'save-failed' };
    }
  };

  let state = saved({ doc: EMPTY_DOC, problem: null }, false);

  const set = (next: StoreState) => {
    if (next.problem === state.problem && sameDoc(next.doc, state.doc)) return;
    state = next;
    for (const listener of listeners) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    change(update) {
      const latest = saved(state, false);
      set(saved({ ...latest, doc: update(latest.doc) }, true));
    },
    sync: () => set(saved(state, false)),
  };
}
