import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import logoUrl from './assets/logo.svg';
import type { Store } from './storage/store';
import { formatDay, repeatLabel } from './todo/days';
import { closeDraft, EMPTY_DRAFT, isDirty } from './todo/draft';
import {
  addItem,
  bringBack,
  type ContentInput,
  dayWindow,
  deleteItem,
  type Doc,
  eventsOn,
  type Item,
  newId,
  restoreToday,
  sameInput,
  setDayWindow,
  skipToday,
  spanOf,
  withDate,
  writeContent,
} from './todo/items';
import { firstFit, type Span } from './todo/schedule';
import { formatClock } from './todo/time';
import { AddForm } from './ui/AddForm';
import { EditDialog, type EditResult } from './ui/EditDialog';
import { createClock, minuteOn, useShownDay } from './ui/clock';
import { deleteButtonId, ItemList, listOrder, nameButtonId } from './ui/ItemList';
import { PROBLEM_TEXT, ProblemNotice } from './ui/ProblemNotice';
import { blockButtonId, skipButtonId, Timetable } from './ui/Timetable';
import { Toast, UNDO_BUTTON_ID } from './ui/Toast';
import { useIsPhone } from './ui/useIsPhone';
import { getVisibleArea, watchVisibleArea } from './ui/visibleArea';
import { onWake } from './ui/wake';

interface Message {
  id: number;
  text: string;
  undo?: (doc: Doc) => Doc;
  /** 元に戻した後に、フォーカスを置く部品の id。先にあるものから試す */
  focusIds?: string[];
}

/** 開いている編集 */
interface Editing {
  item: Item;
  openerId: string;
}

/** スマホの画面 */
type View = 'list' | 'today';

const NOON = 12 * 60;
/** これより大きく隠れていたら、キーボードが出ているとみなす */
const KEYBOARD_HEIGHT = 100;
const isKeyboardShown = () => getVisibleArea().covered > KEYBOARD_HEIGHT;

const focusById = (id: string) => document.getElementById(id)?.focus({ preventScroll: true });

export function App({ store }: { store: Store }) {
  const { doc, problem } = useSyncExternalStore(store.subscribe, store.getState);
  const isPhone = useIsPhone();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [newItemId, setNewItemId] = useState<string | null>(null);
  const [toast, setToast] = useState<Message | null>(null);
  // 読み上げる文。id を変えて部品を作り直すと、同じ文が続いても読まれる
  const [spoken, setSpoken] = useState({ id: 0, text: '' });
  const [lastProblem, setLastProblem] = useState<typeof problem>(null);
  const isWriting = open && isDirty(draft);
  const busy = isWriting || editing !== null;
  const [clock] = useState(createClock);
  const day = useShownDay(clock, busy);
  const [view, setView] = useState<View>('list');
  const [scrolls, setScrolls] = useState<Partial<Record<View, { top: number; day: number }>>>({});
  const hasKeyboard = useSyncExternalStore(watchVisibleArea, isKeyboardShown);

  const topRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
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
  /** いまある部品のうち、最初のものにフォーカスする。なければ書く欄 */
  const focusFirst = (ids: string[]) => {
    const id = ids.find((id) => document.getElementById(id));
    if (id) focusById(id);
    else focusText();
  };

  const { items } = doc;
  const usable = dayWindow(doc);
  const events = useMemo(() => eventsOn(items, day), [items, day]);
  const suggestStart = (minutes: number) =>
    firstFit(minutes, usable, minuteOn(clock, day), events.map(spanOf)) ?? NOON;

  const add = (input: ContentInput) => {
    const id = newId();
    // 書いている途中に日付が変わっていたら、新しい日の予定にする
    const content = withDate(input, clock.getDay());
    store.change((current) => addItem(current, content, Date.now(), id));
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setNewItemId(id);
    if (content.start === undefined) {
      setToast(null);
      speak(`「${content.name}」を書きました`);
    } else {
      const isToday = eventsOn(store.getState().doc.items, clock.getDay()).some(
        (event) => event.id === id,
      );
      const when = isToday || !content.repeat ? '今日' : repeatLabel(content.repeat);
      showToast({
        text: `「${content.name}」を${when}の${formatClock(content.start)}に入れました`,
        undo: (current) => deleteItem(current, id, Date.now()),
      });
    }
    afterRender.current = () => {
      focusText();
      const scroller = isPhone ? document.documentElement : mainRef.current;
      if (scroller) scroller.scrollTop = 0;
    };
  };

  const remove = (item: Item) => {
    const { wishes, events } = listOrder(items);
    const shown = [...wishes, ...events];
    const index = shown.findIndex((other) => other.id === item.id);
    const next = shown[index + 1] ?? shown[index - 1];
    store.change((current) => deleteItem(current, item.id, Date.now()));
    showToast({
      text: `「${item.content.name}」を削除しました`,
      undo: (current) => writeContent(current, item, item.content, Date.now()),
      focusIds: [nameButtonId(item.id)],
    });
    afterRender.current = () => (next ? focusById(deleteButtonId(next.id)) : focusText());
  };

  const skip = (item: Item) => {
    store.change((current) => skipToday(current, item, day, Date.now()));
    showToast({
      text: `「${item.content.name}」を今日から外しました`,
      undo: (current) => restoreToday(current, item, Date.now()),
      focusIds: [skipButtonId(item.id)],
    });
    afterRender.current = () => focusById(UNDO_BUTTON_ID);
  };

  const back = (item: Item) => {
    store.change((current) => bringBack(current, item, Date.now()));
    setToast(null);
    speak(`「${item.content.name}」を今日に戻しました`);
    afterRender.current = () => focusById(nameButtonId(item.id));
  };

  const changeUsable = ({ start, end }: Span) => {
    store.change((current) => setDayWindow(current, start, end, Date.now()));
    setToast(null);
    speak(`使える時間を${formatClock(start)}〜${formatClock(end)}にしました`);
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
      focusFirst(message.focusIds ?? []);
    };
  };

  const edit = (item: Item, openerId: string) => setEditing({ item, openerId });

  const closeEditing = ({ item, openerId }: Editing, result: EditResult) => {
    const { changed, unusable } = result;
    // 直している途中に日付が変わっていたら、新しい日の予定にする
    const content = withDate(result.content, clock.getDay(), item.content);
    const openers = [openerId, nameButtonId(item.id), blockButtonId(item.id)];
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
        focusIds: openers,
      });
    } else if (notKept) {
      showToast({ text: `「${content.name}」の${notKept}` });
    }
    setEditing(null);
    afterRender.current = () => focusFirst(openers);
  };

  const switchView = (next: View) => {
    if (next === view) return;
    const saved = scrolls[next];
    setScrolls({ ...scrolls, [view]: { top: document.documentElement.scrollTop, day } });
    setView(next);
    if (next === 'today') return;
    afterRender.current = () => {
      document.documentElement.scrollTop = saved?.top ?? 0;
    };
  };

  const notice = problem && <ProblemNotice problem={problem} />;
  const { wishes, events: allEvents } = listOrder(items);
  const showsList = !isPhone || view === 'list';
  const lastSeen = scrolls.today;
  const timetable = (!isPhone || view === 'today') && (
    <Timetable
      key={isPhone ? 'phone' : 'pc'}
      clock={clock}
      day={day}
      busy={busy}
      events={events}
      usable={usable}
      newId={newItemId}
      isPhone={isPhone}
      topRef={topRef}
      bottomRef={navRef}
      initialScroll={isPhone && lastSeen?.day === day ? lastSeen.top : undefined}
      onEdit={edit}
      onSkip={skip}
      onUsable={changeUsable}
    />
  );
  const tab = (name: View, label: string) => (
    <button
      type="button"
      aria-current={view === name ? 'page' : undefined}
      onClick={() => switchView(name)}
    >
      {label}
    </button>
  );

  return (
    <div className="app">
      <div className="top" ref={topRef}>
        <header>
          <img className="logo" src={logoUrl} alt="" />
          <h1>Todo+</h1>
          <span className="date">{formatDay(day)}</span>
          {!isPhone && notice}
        </header>
        {showsList && (
          <div className="write">
            <AddForm
              draft={draft}
              open={open}
              textRef={textRef}
              onDraft={setDraft}
              onOpen={openOrClose}
              onAdd={add}
              suggestStart={suggestStart}
              onDown={() => {
                const first = wishes[0] ?? allEvents[0];
                if (first) document.getElementById(nameButtonId(first.id))?.focus();
              }}
            />
            {wishes.length > 0 && (
              <div className="list-head">
                <h2>やりたいこと</h2>
                <span>時間</span>
              </div>
            )}
          </div>
        )}
      </div>
      {showsList && (
        <main className="list" ref={mainRef}>
          <ItemList
            items={items}
            day={day}
            newId={newItemId}
            onEdit={edit}
            onDelete={remove}
            onBack={back}
            onUp={() => textRef.current?.focus()}
          />
        </main>
      )}
      {isPhone && timetable}
      <div className="bottom">
        {toast && (
          <Toast
            key={toast.id}
            message={toast.text}
            onUndo={toast.undo && (() => undo(toast))}
            onClose={closeToast}
          />
        )}
        {isPhone && !isWriting && notice}
        {isPhone && !isWriting && !hasKeyboard && (
          <nav aria-label="画面の切り替え" ref={navRef}>
            {tab('list', 'やりたいこと')}
            {tab('today', '今日やること')}
          </nav>
        )}
      </div>
      {!isPhone && timetable}
      {editing && (
        <EditDialog
          key={editing.item.id}
          item={editing.item}
          openerId={editing.openerId}
          suggestStart={suggestStart}
          onChange={(input) => {
            const content = withDate(input, day, editing.item.content);
            setToast(null);
            store.change((current) => writeContent(current, editing.item, content, Date.now()));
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
