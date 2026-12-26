import {
  type ReactNode,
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
import { closeDraft, type Draft, EMPTY_DRAFT, isDirty } from './todo/draft';
import {
  addItem,
  bringBack,
  choose,
  type ContentInput,
  deleteItem,
  type Doc,
  eventsOn,
  isEvent,
  isTask,
  type Item,
  newId,
  restoreToday,
  sameInput,
  setDayWindow,
  skipToday,
  unchoose,
  withDate,
  writeContent,
} from './todo/items';
import { arrange, createPlanner, makePlan, placeAgain, restoreSlots, settle } from './todo/plan';
import { fitIn, type Span } from './todo/schedule';
import { formatClock } from './todo/time';
import { AddForm } from './ui/AddForm';
import { EditDialog, type EditResult } from './ui/EditDialog';
import { createClock, minuteOn, useShownDay } from './ui/clock';
import { chooseSwitchId, deleteButtonId, ItemList, listOrder, nameButtonId } from './ui/ItemList';
import { PROBLEM_TEXT, ProblemNotice } from './ui/ProblemNotice';
import { blockButtonId, skipButtonId, Timetable } from './ui/Timetable';
import { Toast, UNDO_BUTTON_ID } from './ui/Toast';
import { useIsPhone } from './ui/useIsPhone';
import { getVisibleArea, watchVisibleArea } from './ui/visibleArea';
import { RELAY_BUTTON_ID, Verdict } from './ui/Verdict';
import { onWake } from './ui/wake';

interface Message {
  id: number;
  text: string;
  undo?: (doc: Doc) => Doc;
  /** 操作の前の内容。自動で置いた時刻を戻すために使う */
  before?: Doc;
  /** 元に戻すと戻る、書きかけの文 */
  draft?: Draft;
  /** 元に戻した後に、フォーカスを置く部品の id。先にあるものから試す */
  focusIds?: string[];
}

/** 開いている編集 */
interface Editing {
  item: Item;
  openerId: string;
  /** 開いたときの内容 */
  before: Doc;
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
  const barRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  /** 画面を描いた後に1回だけすること（フォーカスとスクロール） */
  const afterRender = useRef<(() => void) | null>(null);
  const messageId = useRef(0);
  const [reveal, setReveal] = useState<{ itemId: string } | null>(null);
  const planAt = useMemo(() => createPlanner(doc, day), [doc, day]);

  // 日付が変わったときと、別のタブの変更が届いたときに、置き直す
  useLayoutEffect(() => {
    const update = (current: Doc) => settle(current, day, minuteOn(clock, day), Date.now());
    if (update(doc) !== doc) store.change(update);
  }, [store, clock, doc, day]);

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
  const suggestStart = (minutes: number) =>
    fitIn(planAt(minuteOn(clock, day)).free, minutes) ?? NOON;

  /** 端末の時計に合わせ、今日の日付を返す。書いている途中か編集の途中なら、出している日付 */
  const dayOfOperation = () => {
    clock.refresh();
    return busy ? day : clock.getDay();
  };
  /** 書き終える、直し終えるときは、日付が変わっていれば新しい日にする */
  const dayAfterOperation = () => {
    clock.refresh();
    return clock.getDay();
  };
  /** 内容を変え、選んだものを置き直す。変える前の内容を返す */
  const operate = (update: (doc: Doc) => Doc, on = dayOfOperation()) => {
    let before = doc;
    store.change((current) => {
      before = current;
      return arrange(update(current), on, minuteOn(clock, on), Date.now());
    });
    return before;
  };
  const latestPlan = () => {
    const on = clock.getDay();
    return makePlan(store.getState().doc, on, minuteOn(clock, on));
  };
  /** 操作の結果に、判定を続けて読み上げる */
  const speakResult = (text: string) => {
    const { headline, detail } = latestPlan().verdict;
    speak(`${text}。 ${headline}。${detail}`);
  };
  /** 知らせを出し、判定を続けて読み上げる */
  const showResult = (message: Omit<Message, 'id'>) => {
    showToast(message);
    speakResult(message.text);
  };

  const add = (input: ContentInput) => {
    const id = newId();
    // 書いている途中に日付が変わっていたら、新しい日の予定にする
    const on = dayAfterOperation();
    const content = withDate(input, on);
    const before = operate((current) => addItem(current, content, Date.now(), id), on);
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setNewItemId(id);
    if (content.start === undefined) {
      setToast(null);
      speak(`「${content.name}」を書きました`);
    } else {
      const isToday = eventsOn(store.getState().doc.items, on).some((event) => event.id === id);
      const when = isToday || !content.repeat ? '今日' : repeatLabel(content.repeat);
      showResult({
        before,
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
    const before = operate((current) => deleteItem(current, item.id, Date.now()));
    showResult({
      before,
      text: `「${item.content.name}」を削除しました`,
      undo: (current) => writeContent(current, item, item.content, Date.now()),
      focusIds: [nameButtonId(item.id)],
    });
    afterRender.current = () => (next ? focusById(deleteButtonId(next.id)) : focusText());
  };

  /** 一覧のスイッチ。もう一度押せば戻るので、知らせは出さない */
  const switchChoice = (item: Item) => {
    const isChosen = isTask(item);
    const on = dayOfOperation();
    operate(
      (current) =>
        isChosen ? unchoose(current, [item], Date.now()) : choose(current, item, on, Date.now()),
      on,
    );
    setToast(null);
    if (!isChosen) setReveal({ itemId: item.id });
    speakResult(`「${item.content.name}」を${isChosen ? '外しました' : '選びました'}`);
  };

  /** 書いている途中に、もう書いてあるものを選んだ。書きかけは消す */
  const chooseWritten = (item: Item) => {
    if (isTask(item)) {
      switchChoice(item);
      return;
    }
    const on = dayAfterOperation();
    const before = operate((current) => choose(current, item, on, Date.now()), on);
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setReveal({ itemId: item.id });
    showResult({
      before,
      draft,
      text: `一覧の「${item.content.name}」を選びました`,
      undo: (current) => restoreToday(current, item, Date.now()),
    });
    // スマホでは、キーボードを閉じて判定を見せる
    afterRender.current = () => (isPhone ? focusById(chooseSwitchId(item.id)) : focusText());
  };

  /** 時間割か判定の「外す」。`buttonId` は、押したボタン */
  const drop = (dropped: Item[], buttonId: string) => {
    const on = dayOfOperation();
    const before = operate(
      (current) =>
        dropped.reduce(
          (doc, item) =>
            isEvent(item)
              ? skipToday(doc, item, on, Date.now())
              : unchoose(doc, [item], Date.now()),
          current,
        ),
      on,
    );
    const [only] = dropped;
    const what = dropped.length === 1 && only ? `「${only.content.name}」` : `${dropped.length}件`;
    showResult({
      before,
      text: `${what}を今日から外しました`,
      undo: (current) =>
        dropped.reduce((doc, item) => restoreToday(doc, item, Date.now()), current),
      focusIds: [buttonId],
    });
    afterRender.current = () => focusById(UNDO_BUTTON_ID);
  };

  const relay = () => {
    const before = operate((current) => placeAgain(current, Date.now()));
    const unplaced = latestPlan().tasks.filter(({ start }) => start === null).length;
    showResult({
      before,
      text: `終わっていないものを、いまから並べ直しました${unplaced ? `。${unplaced}件は入りません` : ''}`,
      undo: (current) =>
        before.items
          .filter(isTask)
          .reduce((doc, item) => restoreToday(doc, item, Date.now()), current),
      focusIds: [RELAY_BUTTON_ID],
    });
    afterRender.current = () => focusById(UNDO_BUTTON_ID);
  };

  const back = (item: Item) => {
    operate((current) => bringBack(current, item, Date.now()));
    setToast(null);
    speakResult(`「${item.content.name}」を今日に戻しました`);
    afterRender.current = () => focusById(nameButtonId(item.id));
  };

  const changeUsable = ({ start, end }: Span) => {
    operate((current) => setDayWindow(current, start, end, Date.now()));
    setToast(null);
    speakResult(`使える時間を${formatClock(start)}〜${formatClock(end)}にしました`);
  };

  const undo = (message: Message) => {
    const { undo: revert, before } = message;
    if (!revert) return;
    keepView();
    const restoreView = afterRender.current;
    operate((current) => {
      const reverted = revert(current);
      return before ? restoreSlots(reverted, before, Date.now()) : reverted;
    });
    // 選んだ後に書き始めていたら、その文を残す
    if (message.draft && !isDirty(draft)) {
      setDraft(message.draft);
      setOpen(true);
    }
    setToast(null);
    speakResult('元に戻しました');
    afterRender.current = () => {
      restoreView?.();
      focusFirst(message.focusIds ?? []);
    };
  };

  const edit = (item: Item, openerId: string) => setEditing({ item, openerId, before: doc });
  /** 時刻を決めるときの最初の値。もう時間割にあれば、その時刻 */
  const suggestStartOf = (item: Item) => (minutes: number) => {
    const placed = planAt(minuteOn(clock, day)).tasks.find((task) => task.item.id === item.id);
    return placed && placed.state !== 'late' && placed.start !== null
      ? placed.start
      : suggestStart(minutes);
  };

  const closeEditing = ({ item, openerId, before }: Editing, result: EditResult) => {
    const { changed, unusable } = result;
    // 直している途中に日付が変わっていたら、新しい日の予定にする
    const on = dayAfterOperation();
    const content = withDate(result.content, on, item.content);
    const openers = [openerId, nameButtonId(item.id), blockButtonId(item.id)];
    if (changed) {
      // 編集の途中に別のタブの変更が届いていても、後から直した自分の変更を残す
      const current = store.getState().doc.items.find((other) => other.id === item.id)?.content;
      if (!current || !sameInput(current, content))
        operate((doc) => writeContent(doc, item, content, Date.now()), on);
    }
    const notKept = unusable.length
      ? `${unusable.join('と')}は使えない値だったので、前のままです`
      : '';
    if (changed) {
      showResult({
        before,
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
  const { wishes, events } = listOrder(items);
  const chosenCount = items.filter(isTask).length;
  const showsList = !isPhone || view === 'list';
  const lastSeen = scrolls.today;
  const timetable = (!isPhone || view === 'today') && (
    <Timetable
      key={isPhone ? 'phone' : 'pc'}
      clock={clock}
      day={day}
      busy={busy}
      planAt={planAt}
      reveal={isPhone ? null : reveal}
      newId={newItemId}
      isPhone={isPhone}
      topRef={topRef}
      bottomRef={barRef}
      initialScroll={isPhone && lastSeen?.day === day ? lastSeen.top : undefined}
      onEdit={edit}
      onDrop={(item) => drop([item], skipButtonId(item.id))}
      onUsable={changeUsable}
    />
  );
  const verdict = (
    <Verdict
      clock={clock}
      day={day}
      planAt={planAt}
      isCompact={isPhone && view === 'list'}
      isWriting={draft.text !== ''}
      onEdit={edit}
      onDrop={drop}
      onRelay={relay}
    />
  );
  const tab = (name: View, label: ReactNode) => (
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
              items={items}
              open={open}
              textRef={textRef}
              onDraft={setDraft}
              onOpen={openOrClose}
              onAdd={add}
              onChoose={chooseWritten}
              suggestStart={suggestStart}
              onDown={() => {
                const [wish] = wishes;
                const [event] = events;
                const id = wish ? chooseSwitchId(wish.id) : event && nameButtonId(event.id);
                if (id) document.getElementById(id)?.focus();
              }}
            />
            {wishes.length > 0 && (
              <div className="list-head">
                <span>今日やる</span>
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
            clock={clock}
            planAt={planAt}
            newId={newItemId}
            onChoose={(item) => {
              // スマホでは、キーボードを閉じて判定を見せる
              if (isPhone) textRef.current?.blur();
              switchChoice(item);
            }}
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
          <div className="bar" ref={barRef}>
            {verdict}
            <nav aria-label="画面の切り替え">
              {tab('list', 'やりたいこと')}
              {tab(
                'today',
                <>
                  今日やること
                  {chosenCount > 0 && <small> {chosenCount}件</small>}
                </>,
              )}
            </nav>
          </div>
        )}
      </div>
      {!isPhone && (
        <div className="right">
          {verdict}
          {timetable}
        </div>
      )}
      {editing && (
        <EditDialog
          key={editing.item.id}
          item={editing.item}
          openerId={editing.openerId}
          suggestStart={suggestStartOf(editing.item)}
          onChange={(input) => {
            const content = withDate(input, day, editing.item.content);
            setToast(null);
            operate((current) => writeContent(current, editing.item, content, Date.now()));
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
