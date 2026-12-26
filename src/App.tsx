import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import logoUrl from './assets/logo.svg';
import type { Store } from './storage/store';
import { closeDraft, EMPTY_DRAFT, isDirty } from './todo/draft';
import {
  addItem,
  type ContentInput,
  deleteItem,
  type Doc,
  type Item,
  newId,
  sameInput,
  writeContent,
} from './todo/items';
import { AddForm } from './ui/AddForm';
import { EditDialog, type EditResult } from './ui/EditDialog';
import { deleteButtonId, ItemList, nameButtonId } from './ui/ItemList';
import { PROBLEM_TEXT, ProblemNotice } from './ui/ProblemNotice';
import { Toast } from './ui/Toast';
import { useIsPhone } from './ui/useIsPhone';
import { useToday } from './ui/useToday';
import { getVisibleArea, watchVisibleArea } from './ui/visibleArea';
import { onWake } from './ui/wake';

interface Message {
  id: number;
  text: string;
  undo?: (doc: Doc) => Doc;
  /** 元に戻した後に、フォーカスを置く項目 */
  itemId?: string;
}

const focusById = (id: string) => document.getElementById(id)?.focus({ preventScroll: true });

export function App({ store }: { store: Store }) {
  const { doc, problem } = useSyncExternalStore(store.subscribe, store.getState);
  const isPhone = useIsPhone();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [newItemId, setNewItemId] = useState<string | null>(null);
  const [toast, setToast] = useState<Message | null>(null);
  // 読み上げる文。id を変えて部品を作り直すと、同じ文が続いても読まれる
  const [spoken, setSpoken] = useState({ id: 0, text: '' });
  const [lastProblem, setLastProblem] = useState<typeof problem>(null);
  const today = useToday((open && isDirty(draft)) || editing !== null);

  const topRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  /** 画面を描いた後に1回だけすること（フォーカスとスクロール） */
  const afterRender = useRef<(() => void) | null>(null);
  const messageId = useRef(0);

  const speak = (text: string) => setSpoken((last) => ({ id: last.id + 1, text }));

  if (problem !== lastProblem) {
    setLastProblem(problem);
    if (problem) speak(PROBLEM_TEXT[problem]);
    else if (lastProblem === 'save-failed') speak('保存できました');
  }

  useLayoutEffect(() => {
    const run = afterRender.current;
    afterRender.current = null;
    run?.();
  });

  /** いま見えている一番上の行が、描いた後も同じ高さに残るようにする */
  const keepView = useCallback(() => {
    const main = mainRef.current;
    if (!main) return;
    const edge = isPhone
      ? (topRef.current?.getBoundingClientRect().bottom ?? 0)
      : main.getBoundingClientRect().top;
    const seen = [...main.querySelectorAll<HTMLElement>('[data-id]')]
      .map((row) => ({ id: row.dataset.id, rect: row.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > edge);
    afterRender.current = () => {
      for (const { id, rect } of seen) {
        const row = main.querySelector(`[data-id="${id}"]`);
        if (!row) continue;
        const moved = row.getBoundingClientRect().top - rect.top;
        (isPhone ? document.documentElement : main).scrollTop += moved;
        return;
      }
    };
  }, [isPhone]);

  // 別のタブの変更を取り込む。戻ってきたときは、保存できていなかった分も保存し直す
  useEffect(() => {
    const sync = () => {
      const before = store.getState();
      keepView();
      store.sync();
      if (store.getState() === before) afterRender.current = null;
    };
    window.addEventListener('storage', sync);
    const stopWatching = onWake(sync);
    return () => {
      window.removeEventListener('storage', sync);
      stopWatching();
    };
  }, [store, keepView]);

  useLayoutEffect(() => {
    const measure = () => {
      const { top, height, covered } = getVisibleArea();
      const { style } = document.documentElement;
      style.setProperty('--visible-top', `${top}px`);
      style.setProperty('--visible-height', `${height}px`);
      style.setProperty('--covered', `${covered}px`);
    };
    measure();
    return watchVisibleArea(measure);
  }, []);

  const showToast = (message: Omit<Message, 'id'>) => {
    messageId.current += 1;
    setToast({ ...message, id: messageId.current });
    speak(message.text);
  };
  const closeToast = useCallback(() => setToast(null), []);

  const openOrClose = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setDraft(closeDraft);
  }, []);

  const focusText = () => textRef.current?.focus({ preventScroll: true });

  const add = (input: ContentInput) => {
    const id = newId();
    store.change((current) => addItem(current, input, Date.now(), id));
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setToast(null);
    setNewItemId(id);
    speak(`「${input.name}」を書きました`);
    afterRender.current = () => {
      focusText();
      const scroller = isPhone ? document.documentElement : mainRef.current;
      if (scroller) scroller.scrollTop = 0;
    };
  };

  const remove = (item: Item) => {
    const index = doc.items.findIndex((other) => other.id === item.id);
    const next = doc.items[index + 1] ?? doc.items[index - 1];
    store.change((current) => deleteItem(current, item.id, Date.now()));
    showToast({
      text: `「${item.content.name}」を削除しました`,
      undo: (current) => writeContent(current, item, item.content, Date.now()),
      itemId: item.id,
    });
    afterRender.current = () => (next ? focusById(deleteButtonId(next.id)) : focusText());
  };

  const undo = (message: Message) => {
    if (!message.undo) return;
    keepView();
    const restoreView = afterRender.current;
    store.change(message.undo);
    setToast(null);
    speak('元に戻しました');
    afterRender.current = () => {
      restoreView?.();
      if (message.itemId) focusById(nameButtonId(message.itemId));
    };
  };

  const closeEditing = (item: Item, { content, changed, unusable }: EditResult) => {
    if (changed) {
      // 編集の途中に別のタブの変更が届いていても、後から直した自分の変更を残す
      const current = store.getState().doc.items.find((other) => other.id === item.id)?.content;
      if (!current || !sameInput(current, content))
        store.change((doc) => writeContent(doc, item, content, Date.now()));
    }
    const notKept = unusable.length
      ? `${unusable.join('と')}は使えない値だったので、前のままです`
      : '';
    if (changed) {
      showToast({
        text: `「${content.name}」を直しました${notKept && `。${notKept}`}`,
        undo: (current) => writeContent(current, item, item.content, Date.now()),
        itemId: item.id,
      });
    } else if (notKept) {
      showToast({ text: `「${content.name}」の${notKept}` });
    }
    setEditing(null);
    afterRender.current = () => {
      if (document.getElementById(nameButtonId(item.id))) focusById(nameButtonId(item.id));
      else focusText();
    };
  };

  const notice = problem && <ProblemNotice problem={problem} />;
  const { items } = doc;

  return (
    <div className="app">
      <div className="top" ref={topRef}>
        <header>
          <img className="logo" src={logoUrl} alt="" />
          <h1>Todo+</h1>
          <span className="date">{today}</span>
          {!isPhone && notice}
        </header>
        <div className="column">
          <AddForm
            draft={draft}
            open={open}
            textRef={textRef}
            onDraft={setDraft}
            onOpen={openOrClose}
            onAdd={add}
            onDown={() => {
              const first = items[0];
              if (first) document.getElementById(nameButtonId(first.id))?.focus();
            }}
          />
          {items.length > 0 && (
            <div className="list-head">
              <h2>やりたいこと</h2>
              <span>時間</span>
            </div>
          )}
        </div>
      </div>
      <main ref={mainRef}>
        <div className="column">
          {items.length > 0 ? (
            <ItemList
              items={items}
              newId={newItemId}
              onEdit={setEditing}
              onDelete={remove}
              onUp={() => textRef.current?.focus()}
            />
          ) : (
            <div className="empty">
              <strong>思いついたことを、上に書いてください</strong>
              <p>
                今日やるかどうかは、後で選べます。時間が分かるなら「洗濯
                40分」のように続けて書けます。
              </p>
            </div>
          )}
        </div>
      </main>
      <div className="bottom">
        {toast && (
          <Toast
            key={toast.id}
            message={toast.text}
            onUndo={toast.undo && (() => undo(toast))}
            onClose={closeToast}
          />
        )}
        {isPhone && !(open && isDirty(draft)) && notice}
      </div>
      {editing && (
        <EditDialog
          key={editing.id}
          item={editing}
          onChange={(content) => {
            setToast(null);
            store.change((current) => writeContent(current, editing, content, Date.now()));
          }}
          onClose={(result) => closeEditing(editing, result)}
        />
      )}
      <div className="visually-hidden" role="status">
        <span key={spoken.id}>{spoken.text}</span>
      </div>
    </div>
  );
}
