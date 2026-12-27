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
  clearStart,
  type ContentInput,
  deleteItem,
  type Doc,
  eventsOn,
  isEvent,
  isLockedOn,
  isTask,
  type Item,
  itemOn,
  newId,
  restoreLock,
  restoreToday,
  sameInput,
  setDayWindow,
  setDone,
  setLock,
  setStart,
  skipToday,
  type Task,
  tasksOf,
  unchoose,
  withDate,
  writeContent,
} from './todo/items';
import {
  arrange,
  complete,
  createPlanner,
  makePlan,
  moveToFree,
  type Plan,
  placeAgain,
  type PlannedTask,
  restoreSlots,
  settle,
} from './todo/plan';
import { canReset, isNewDay, repeatCount, resetDay, startDay, undoReset } from './todo/reset';
import { fitIn, nearestStart, type Span } from './todo/schedule';
import { formatClock } from './todo/time';
import { AddForm } from './ui/AddForm';
import { BeforeDraw } from './ui/BeforeDraw';
import { EditDialog, type EditResult } from './ui/EditDialog';
import { createClock, minuteOn, useShownDay } from './ui/clock';
import { chooseSwitchId, deleteButtonId, ItemList, listOrder, nameButtonId } from './ui/ItemList';
import { LOCK_BUTTON_ID, LockBar } from './ui/LockBar';
import { NewDay } from './ui/NewDay';
import { PROBLEM_TEXT, ProblemNotice } from './ui/ProblemNotice';
import { RESET_BUTTON_ID, ResetButton } from './ui/ResetButton';
import { StartDialog } from './ui/StartDialog';
import { blockButtonId, doneButtonId, skipButtonId, timeButtonId } from './ui/TimeBlock';
import { Timetable } from './ui/Timetable';
import { Toast, UNDO_BUTTON_ID } from './ui/Toast';
import { useIsPhone } from './ui/useIsPhone';
import { getVisibleArea, watchVisibleArea } from './ui/visibleArea';
import { FIX_BUTTON_ID, unfitDoneId, Verdict } from './ui/Verdict';
import { onWake } from './ui/wake';

/** 操作の前と後の内容 */
interface Change {
  before: Doc;
  after: Doc;
}

interface Message {
  id: number;
  text: string;
  undo?: (doc: Doc) => Doc;
  /** 知らせた操作。「元に戻す」で、自動で置いた時刻を戻すために使う */
  change?: Change;
  /** 「元に戻す」のほかに出すボタン */
  action?: { label: string; run: () => void };
  /** 矢印キーで動かした項目。続けて動かしたら、最初の前まで戻せるようにする */
  nudged?: Item;
  /** 元に戻すと戻る、書きかけの文 */
  draft?: Draft;
  /** 元に戻した後に、フォーカスを置く部品の id。先にあるものから試す */
  focusIds?: string[];
}

/** 開いている編集 */
interface Editing {
  item: Item;
  openerId: string;
  /** 開いてから、いままでの変更 */
  change: Change;
}

/** 開いている「はじめる時刻」の欄 */
interface Timing {
  item: Task;
  start: number;
  isManual: boolean;
  openerId: string;
  /** 開いてから、いままでの変更 */
  change: Change;
}

/** 引いている間、画面に出しておく内容 */
interface Held {
  doc: Doc;
  plan: Plan;
  now: number;
}

/** スマホの画面 */
type View = 'list' | 'today';

/** 書いた項目を目立たせる時間。CSS の動きの長さと同じ */
const NEW_MS = 1200;
const NOON = 12 * 60;
/** これより大きく隠れていたら、キーボードが出ているとみなす */
const KEYBOARD_HEIGHT = 100;
const isKeyboardShown = () => getVisibleArea().covered > KEYBOARD_HEIGHT;

/** 操作で今日の分が変わった項目。操作の前の値 */
const movedItems = ({ before, after }: Change) => {
  const changedAt = new Map(after.items.map((item) => [item.id, item.today?.at]));
  return before.items.filter((item) => changedAt.get(item.id) !== item.today?.at);
};

const focusById = (id: string) => document.getElementById(id)?.focus({ preventScroll: true });

export function App({ store }: { store: Store }) {
  const { doc: latest, problem } = useSyncExternalStore(store.subscribe, store.getState);
  const [held, setHeld] = useState<Held | null>(null);
  // 引いている間は、別のタブの変更や時計で、引いている項目の周りを動かさない
  const doc = held?.doc ?? latest;
  const isPhone = useIsPhone();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [timing, setTiming] = useState<Timing | null>(null);
  const [newItemId, setNewItemId] = useState<string | null>(null);
  const [toast, setToast] = useState<Message | null>(null);
  // 読み上げる文。id を変えて部品を作り直すと、同じ文が続いても読まれる
  const [spoken, setSpoken] = useState({ id: 0, text: '' });
  const [lastProblem, setLastProblem] = useState<typeof problem>(null);
  const isWriting = open && isDirty(draft);
  const busy = isWriting || editing !== null || timing !== null || held !== null;
  const [clock] = useState(createClock);
  const day = useShownDay(clock, busy);
  const [view, setView] = useState<View>('list');
  const [scrolls, setScrolls] = useState<Partial<Record<View, { top: number; day: number }>>>({});
  const [resets, setResets] = useState(0);
  const hasKeyboard = useSyncExternalStore(watchVisibleArea, isKeyboardShown);

  const topRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  /** 画面を描いた後に1回だけすること（フォーカスとスクロール） */
  const afterRender = useRef<(() => void) | null>(null);
  const messageId = useRef(0);
  const [reveal, setReveal] = useState<{ itemId: string } | null>(null);
  const planAt = useMemo(
    () => (held ? () => held.plan : createPlanner(doc, day)),
    [held, doc, day],
  );

  // 日付が変わったときと、別のタブの変更が届いたときに、案内を出すかを決めて、置き直す
  useLayoutEffect(() => {
    // 何も書いていなければ、開いただけでは保存しない
    if (!latest.items.length) return;
    const update = (current: Doc) =>
      settle(startDay(current, day, Date.now()), day, minuteOn(clock, day), Date.now());
    if (update(latest) !== latest) store.change(update);
  }, [store, clock, latest, day]);

  // 案内を出すかは、描くときにも決める。上で保存してから描くと、出したまま次の日になったときに、
  // 案内が一度消えて、フォーカスと一覧の位置が変わる
  const isNew = useMemo(() => isNewDay(startDay(doc, day, 0), day), [doc, day]);

  // 案内が出る、消えるときに、一覧の見ている行を動かさない。一番上を見ているときは、一番上のまま。
  // 「今日やること」では、時間割が自分で位置を保つ
  const newDayRef = useRef<HTMLElement>(null);
  /** 描き直す直前の、案内の高さと、一覧の位置 */
  const beforeDraw = useRef<{ height: number; scrollTop: number }>(null);
  const listScroller = () =>
    isPhone ? (view === 'list' ? document.documentElement : null) : mainRef.current;
  const newDayHeight = () => newDayRef.current?.offsetHeight ?? 0;
  useLayoutEffect(() => {
    const [before, scroller] = [beforeDraw.current, listScroller()];
    if (before && scroller && before.scrollTop > 0)
      scroller.scrollTop = before.scrollTop + newDayHeight() - before.height;
    // 案内が出た、消えたときだけ比べる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew]);

  // 光るのは1回だけ。印を残すと、画面を切り替えて作り直したときに、また光る
  useEffect(() => {
    if (newItemId === null) return;
    const timer = window.setTimeout(() => setNewItemId(null), NEW_MS);
    return () => window.clearTimeout(timer);
  }, [newItemId]);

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
    const edgeOf = () =>
      isPhone
        ? (topRef.current?.getBoundingClientRect().bottom ?? 0)
        : main.getBoundingClientRect().top;
    const scroller = isPhone ? document.documentElement : main;
    const edge = edgeOf();
    // 一番上を見ていたら、案内が出ても、一番上の行を隠さない
    const isAtTop = scroller.scrollTop === 0;
    const seen = [...main.querySelectorAll<HTMLElement>('[data-id]')]
      .map((row) => ({ id: row.dataset.id, rect: row.getBoundingClientRect() }))
      .filter(({ rect }) => rect.bottom > edge);
    afterRender.current = () => {
      for (const { id, rect } of seen) {
        const row = main.querySelector(`[data-id="${id}"]`);
        if (!row) continue;
        const moved = row.getBoundingClientRect().top - rect.top;
        scroller.scrollTop += moved - (isAtTop ? edgeOf() - edge : 0);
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

  const items = useMemo(() => doc.items.map((item) => itemOn(item, day)), [doc, day]);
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
  /** 内容を変え、選んだものを置き直す。先に、新しい日の案内を出すかを決めておく */
  const operate = (update: (doc: Doc) => Doc, on = dayOfOperation()): Change => {
    let before = latest;
    store.change((current) => {
      before = startDay(current, on, Date.now());
      return arrange(update(before), on, minuteOn(clock, on), Date.now());
    });
    setNewItemId(null);
    return { before, after: store.getState().doc };
  };
  const latestPlan = (on = clock.getDay()) =>
    makePlan(store.getState().doc, on, minuteOn(clock, on));
  const plannedNow = (item: Item, on = clock.getDay()) =>
    latestPlan(on).tasks.find((task) => task.item.id === item.id);
  /** 書いた、直した結果、くり返しで選ばれたか外れたら、読み上げに足す文を返し、時間割で見せる */
  const showChoice = (itemId: string, before: Doc, on: number) => {
    const { items } = store.getState().doc;
    const isIn = (list: Item[]) => tasksOf(list, on).some(({ id }) => id === itemId);
    if (isIn(items)) {
      if (isIn(before.items)) return '';
      setReveal({ itemId });
      return '。今日やることに選びました';
    }
    // 予定に変えたものは、時間割に残る
    const isNowEvent = items.some((item) => item.id === itemId && isEvent(item));
    return isIn(before.items) && !isNowEvent ? '。今日やることから外れました' : '';
  };
  /** 操作の結果に、判定を続けて読み上げる */
  const speakResult = (text: string) => {
    const { headline, detail } = latestPlan().verdict;
    speak(`${text}。 ${headline}。${detail}`);
  };
  /** 知らせを出し、判定を続けて読み上げる。`more` は、読み上げだけに足す文 */
  const showResult = (message: Omit<Message, 'id'>, more = '') => {
    showToast(message);
    speakResult(message.text + more);
  };

  const add = (input: ContentInput) => {
    const id = newId();
    // 書いている途中に日付が変わっていたら、新しい日の予定にする
    const on = dayAfterOperation();
    const content = withDate(input, on);
    const change = operate((current) => addItem(current, content, Date.now(), id, on), on);
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setNewItemId(id);
    if (content.start === undefined) {
      setToast(null);
      const text = `「${content.name}」を書きました`;
      const choice = showChoice(id, change.before, on);
      if (choice) speakResult(text + choice);
      else speak(text);
    } else {
      const isToday = eventsOn(store.getState().doc.items, on).some((event) => event.id === id);
      const when = isToday || !content.repeat ? '今日' : repeatLabel(content.repeat);
      showResult({
        change,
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
    const change = operate((current) => deleteItem(current, item.id, Date.now()));
    showResult({
      change,
      text: `「${item.content.name}」を削除しました`,
      undo: (current) => writeContent(current, item, item.content, Date.now()),
      focusIds: [nameButtonId(item.id)],
    });
    afterRender.current = () => (next ? focusById(deleteButtonId(next.id)) : focusText());
  };

  /**
   * 一覧のスイッチ。もう一度押せば戻るので、知らせは出さない。
   * 手で決めた時刻は、もう一度選んでも戻らないので、「元に戻す」を出す
   */
  const switchChoice = (item: Item) => {
    const isChosen = isTask(item);
    const on = dayOfOperation();
    const isManual = plannedNow(item, on)?.isManual;
    const change = operate(
      (current) =>
        isChosen
          ? unchoose(current, [item], on, Date.now())
          : choose(current, item, on, Date.now()),
      on,
    );
    if (isManual) {
      showResult({
        change,
        text: `「${item.content.name}」を今日から外しました`,
        undo: (current) => restoreToday(current, item, Date.now()),
        focusIds: [chooseSwitchId(item.id)],
      });
      return;
    }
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
    const change = operate((current) => choose(current, item, on, Date.now()), on);
    setDraft(EMPTY_DRAFT);
    setOpen(false);
    setReveal({ itemId: item.id });
    showResult({
      change,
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
    const change = operate(
      (current) =>
        dropped.reduce(
          (doc, item) =>
            isEvent(item)
              ? skipToday(doc, item, on, Date.now())
              : unchoose(doc, [item], on, Date.now()),
          current,
        ),
      on,
    );
    const [only] = dropped;
    const what = dropped.length === 1 && only ? `「${only.content.name}」` : `${dropped.length}件`;
    showResult({
      change,
      text: `${what}を今日から外しました`,
      undo: (current) =>
        dropped.reduce((doc, item) => restoreToday(doc, item, Date.now()), current),
      focusIds: [buttonId],
    });
    afterRender.current = () => focusById(UNDO_BUTTON_ID);
  };

  /** ボタン1つで動かした（`change`）ものを、知らせる。元に戻すと、動かす前の値に戻る */
  const showMoved = (change: Change, text: string) => {
    const moved = movedItems(change);
    showResult({
      change,
      text,
      undo: (current) => moved.reduce((doc, item) => restoreToday(doc, item, Date.now()), current),
      focusIds: [FIX_BUTTON_ID],
    });
    afterRender.current = () => focusById(UNDO_BUTTON_ID);
  };

  const relay = () => {
    const on = dayOfOperation();
    const change = operate(
      (current) => placeAgain(current, on, minuteOn(clock, on), Date.now()),
      on,
    );
    const unplaced = latestPlan(on).tasks.filter(({ start }) => start === null).length;
    showMoved(
      change,
      `終わっていないものを、いまから並べ直しました${unplaced ? `。${unplaced}件は入りません` : ''}`,
    );
  };

  /** 「空きに移す」 */
  const moveAll = () => {
    const on = dayOfOperation();
    const now = minuteOn(clock, on);
    const change = operate((current) => moveToFree(current, on, now, Date.now()), on);
    const moved = movedItems(change);
    const unplacedIn = (doc: Doc) =>
      makePlan(doc, on, now).tasks.filter(({ start }) => start === null);
    const wereUnplaced = unplacedIn(change.before).map(({ item }) => item.id);
    const lost = unplacedIn(change.after).filter(({ item }) => !wereUnplaced.includes(item.id));
    const placed = latestPlan(on).tasks.filter(
      ({ item, start }) => start !== null && moved.some(({ id }) => id === item.id),
    );
    const [onlyPlaced, onlyLost] = [placed, lost].map((tasks) =>
      tasks.length === 1 ? tasks[0] : undefined,
    );
    const texts = [
      onlyPlaced
        ? `「${onlyPlaced.item.content.name}」を${formatClock(onlyPlaced.start ?? 0)}に移しました`
        : placed.length && `${placed.length}件を空きに移しました`,
      onlyLost
        ? `「${onlyLost.item.content.name}」を外さないと収まりません`
        : lost.length && `${lost.length}件を外さないと収まりません`,
    ];
    const [first] = placed;
    if (first) setReveal({ itemId: first.item.id });
    showMoved(change, texts.filter(Boolean).join('。'));
  };

  /** 完了の四角。もう一度押せば戻るので、知らせは出さない */
  const switchDone = (item: Task) => {
    const on = dayOfOperation();
    const isDone = item.today.done !== undefined;
    operate(
      (current) =>
        isDone
          ? setDone(current, item, undefined, Date.now())
          : complete(current, item, on, minuteOn(clock, on), Date.now()),
      on,
    );
    setToast(null);
    speakResult(`「${item.content.name}」を${isDone ? '未完了' : '完了'}にしました`);
    // 判定の中と時間割の間を移ると、押した四角はなくなる
    afterRender.current = () => {
      if (document.activeElement === document.body)
        focusFirst([doneButtonId(item.id), unfitDoneId(item.id)]);
    };
  };

  const switchLock = (isLocked: boolean) => {
    const on = dayOfOperation();
    const change = operate(
      (current) => setLock(current, isLocked ? on : undefined, Date.now()),
      on,
    );
    showResult({
      change,
      text: isLocked
        ? '予定を確定しました。選んだり完了にしたりしても、ほかの時刻は動きません'
        : '確定を解除しました',
      undo: (current) => restoreLock(current, change.before, change.after, Date.now()),
      focusIds: [LOCK_BUTTON_ID],
    });
    afterRender.current = () => focusFirst([LOCK_BUTTON_ID, UNDO_BUTTON_ID]);
  };

  /** 確認なしで、すぐに片付ける。スマホでは、選び始められるように「やりたいこと」の一番上に戻る */
  const reset = () => {
    const on = dayOfOperation();
    keepView();
    const restoreView = afterRender.current;
    const change = operate((current) => resetDay(current, on, Date.now()), on);
    const { before, after } = change;
    const left = new Set(after.items.map(({ id }) => id));
    const cleared = before.items.filter((item) => !isEvent(item) && !left.has(item.id)).length;
    // 押す前に、案内と `title` に出していた数と同じ
    const count = repeatCount(before, on);
    showResult({
      change,
      text: [
        'リセットしました',
        ...(cleared ? [`完了した${cleared}件を片付けました`] : []),
        ...(count ? [`くり返す${count}件を選んであります`] : []),
      ].join('。'),
      undo: (current) => undoReset(current, before, after),
      focusIds: [RESET_BUTTON_ID],
    });
    setResets((times) => times + 1);
    setScrolls({});
    setView('list');
    afterRender.current = () => {
      if (isPhone) document.documentElement.scrollTop = 0;
      else restoreView?.();
      focusById(UNDO_BUTTON_ID);
    };
  };

  /** 確定しているので、動かさなかった */
  const refuse = () =>
    showToast({
      text: '確定済みなので、動かしていません。時刻を押すと変えられます',
      action: { label: '確定を解除', run: () => switchLock(false) },
    });

  /** 手で時刻を変えた */
  const showStart = (item: Item, change: Change, message: Partial<Message> = {}) => {
    const start = plannedNow(item)?.start ?? null;
    const name = `「${item.content.name}」を`;
    setReveal({ itemId: item.id });
    showResult({
      change,
      text:
        start === null
          ? `${name}外さないと収まりません`
          : `${name}${formatClock(start)}に動かしました`,
      undo: (current) => restoreToday(current, item, Date.now()),
      focusIds: [timeButtonId(item.id)],
      ...message,
    });
  };

  /** 左の時刻で ↑↓ を押した。使える時間の端では止まる */
  const nudge = (item: Task, minutes: number) => {
    const on = dayOfOperation();
    if (isLockedOn(store.getState().doc, on)) {
      refuse();
      return;
    }
    const start = plannedNow(item, on)?.start;
    if (typeof start !== 'number') return;
    const { usable } = latestPlan(on);
    const next = nearestStart(start + minutes, item.content.minutes, usable);
    if (next === null || next === start) return;
    const change = operate((current) => setStart(current, item, on, next, Date.now()), on);
    // 続けて動かしている間は、1回の「元に戻す」で、最初の前まで戻せるようにする
    const first = toast?.nudged?.id === item.id ? toast : undefined;
    const from = first?.nudged ?? item;
    showStart(
      from,
      { before: first?.change?.before ?? change.before, after: change.after },
      { nudged: from },
    );
  };

  const startDrag = () => {
    const now = minuteOn(clock, day);
    setHeld({ doc, plan: planAt(now), now });
  };
  const endDrag = (item: Task, start: number | null) => {
    keepView();
    setHeld(null);
    if (start === null) return;
    // 引いている途中に日付が変わっていたら、新しい日の時刻にする
    const on = dayAfterOperation();
    store.sync();
    const current = store.getState().doc;
    const found = current.items.find(({ id }) => id === item.id);
    const target = found && itemOn(found, on);
    // 引いている途中に、別のタブで外す、削除する、完了にする、確定するをしていた
    if (!target || !isTask(target) || target.today.done) return;
    if (isLockedOn(current, on)) {
      refuse();
      return;
    }
    const change = operate((current) => setStart(current, target, on, start, Date.now()), on);
    showStart(target, change);
  };

  const openTiming = ({ item, start, isManual }: PlannedTask, openerId: string) => {
    if (start === null) return;
    setTiming({ item, start, isManual, openerId, change: { before: latest, after: latest } });
  };
  /** 欄の値を、すぐに時間割へ出す。開いたときの始まりなら、開く前に戻す */
  const changeStart = ({ item, start, change }: Timing, next: number, on = day) =>
    operate(
      (current) =>
        next === start
          ? restoreSlots(
              restoreToday(current, item, Date.now()),
              change.before,
              change.after,
              Date.now(),
            )
          : setStart(current, item, on, next, Date.now()),
      on,
    );
  const closeTiming = (
    { item, start, openerId, change }: Timing,
    next: number,
    isUnusable: boolean,
  ) => {
    // 途中に日付が変わっていたら、新しい日の時刻にする
    const on = dayAfterOperation();
    let { after } = change;
    if (next !== start && on !== day)
      ({ after } = operate((current) => setStart(current, item, on, next, Date.now()), on));
    if (isUnusable) {
      showToast({
        text: `「${item.content.name}」の時刻は使えない値だったので、前のままです`,
      });
    } else if (next !== start) {
      showStart(item, { before: change.before, after }, { focusIds: [openerId] });
    }
    setTiming(null);
    afterRender.current = () => focusFirst([openerId, nameButtonId(item.id)]);
  };
  const returnToAuto = ({ item, openerId, change }: Timing) => {
    const { after } = operate((current) => clearStart(current, item, Date.now()));
    showStart(item, { before: change.before, after }, { focusIds: [openerId] });
    setTiming(null);
    afterRender.current = () => focusFirst([openerId, unfitDoneId(item.id), nameButtonId(item.id)]);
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
    const { undo: revert, change } = message;
    if (!revert) return;
    keepView();
    const restoreView = afterRender.current;
    operate((current) => {
      const reverted = revert(current);
      return change ? restoreSlots(reverted, change.before, change.after, Date.now()) : reverted;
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

  const edit = (item: Item, openerId: string) =>
    setEditing({ item, openerId, change: { before: latest, after: latest } });
  /**
   * 直している途中の内容を、すぐに画面へ出す。途中の値でほかのものが動いた分は戻し、
   * どう直しても、最後の内容だけで時刻が決まるようにする
   */
  const changeEditing = (current: Editing, input: ContentInput) => {
    const { item, change } = current;
    const content = withDate(input, day, item.content);
    const { after } = operate((doc) => {
      const written = writeContent(doc, item, content, Date.now(), day);
      return restoreSlots(written, change.before, change.after, Date.now());
    });
    setToast(null);
    setEditing({ ...current, change: { before: change.before, after } });
  };
  /** 時刻を決めるときの最初の値。もう時間割にあれば、その時刻 */
  const suggestStartOf = (item: Item) => (minutes: number) => {
    const placed = planAt(minuteOn(clock, day)).tasks.find((task) => task.item.id === item.id);
    return placed && placed.state !== 'late' && placed.start !== null
      ? placed.start
      : suggestStart(minutes);
  };

  const closeEditing = ({ item, openerId, change }: Editing, result: EditResult) => {
    const { before } = change;
    const { changed, unusable } = result;
    // 直している途中に日付が変わっていたら、新しい日の予定にし、曜日も新しい日で決める
    const on = dayAfterOperation();
    const content = withDate(result.content, on, item.content);
    const openers = [openerId, nameButtonId(item.id), blockButtonId(item.id)];
    if (changed) {
      // 編集の途中に別のタブの変更が届いていても、後から直した自分の変更を残す
      const current = store.getState().doc.items.find((other) => other.id === item.id)?.content;
      if (!current || !sameInput(current, content) || on !== day)
        operate((doc) => writeContent(doc, item, content, Date.now(), on), on);
    }
    const notKept = unusable.length
      ? `${unusable.join('と')}は使えない値だったので、前のままです`
      : '';
    if (changed) {
      showResult(
        {
          change: { before, after: store.getState().doc },
          text: `「${content.name}」を直しました${notKept && `。${notKept}`}`,
          undo: (current) => writeContent(current, item, item.content, Date.now()),
          focusIds: openers,
        },
        showChoice(item.id, before, on),
      );
    } else if (notKept) {
      showToast({ text: `「${content.name}」の${notKept}` });
    }
    setEditing(null);
    afterRender.current = () => focusFirst(openers);
  };

  const switchView = (next: View) => {
    if (next === view) return;
    setNewItemId(null);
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
  const tasks = tasksOf(items, day);
  const doneCount = tasks.filter(({ today }) => today.done).length;
  const liveCount = tasks.length - doneCount;
  const isLocked = isLockedOn(doc, day);
  const resetCount = repeatCount(doc, day);
  const showsList = !isPhone || view === 'list';
  const lastSeen = scrolls.today;
  const timetable = (!isPhone || view === 'today') && (
    <Timetable
      key={isPhone ? 'phone' : 'pc'}
      clock={clock}
      day={day}
      busy={busy}
      heldNow={held?.now}
      planAt={planAt}
      isLocked={isLocked}
      reveal={reveal}
      newId={newItemId}
      isPhone={isPhone}
      topRef={topRef}
      bottomRef={barRef}
      initialScroll={isPhone && lastSeen?.day === day ? lastSeen.top : undefined}
      resets={resets}
      onEdit={edit}
      onDrop={(item) => drop([item], skipButtonId(item.id))}
      onDone={switchDone}
      onTime={openTiming}
      onNudge={nudge}
      onUsable={changeUsable}
      onDragStart={startDrag}
      onDragEnd={endDrag}
      onRefuse={refuse}
    />
  );
  const verdict = (
    <Verdict
      clock={clock}
      day={day}
      planAt={planAt}
      isCompact={isPhone && view === 'list'}
      isWriting={draft.text !== ''}
      isLocked={isLocked}
      onEdit={edit}
      onDrop={drop}
      onDone={switchDone}
      onRelay={relay}
      onMoveToFree={moveAll}
    />
  );
  const lockBar = (
    <LockBar
      isLocked={isLocked}
      doneCount={doneCount}
      count={tasks.length}
      isPhone={isPhone}
      onLock={switchLock}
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
      <BeforeDraw
        onMeasure={() => {
          beforeDraw.current = {
            height: newDayHeight(),
            scrollTop: listScroller()?.scrollTop ?? 0,
          };
        }}
      />
      <div className="top" ref={topRef}>
        <header>
          <img className="logo" src={logoUrl} alt="" />
          <h1>Todo+</h1>
          <span className="date">{formatDay(day)}</span>
          {!isPhone && notice}
          {!isNew && canReset(doc, day) && (
            <ResetButton count={resetCount} hasIcon={!isPhone} onReset={reset} />
          )}
        </header>
        {isNew && (
          <NewDay
            ref={newDayRef}
            clock={clock}
            day={day}
            planAt={planAt}
            count={resetCount}
            isWriting={draft.text !== ''}
            onReset={reset}
          />
        )}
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
        {isPhone && view === 'today' && lockBar}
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
            action={toast.action}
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
                  {liveCount > 0 && <small> {liveCount}件</small>}
                </>,
              )}
            </nav>
          </div>
        )}
      </div>
      {!isPhone && (
        <div className="right">
          {verdict}
          {lockBar}
          {timetable}
        </div>
      )}
      {editing && (
        <EditDialog
          key={editing.item.id}
          item={editing.item}
          openerId={editing.openerId}
          suggestStart={suggestStartOf(editing.item)}
          onChange={(input) => changeEditing(editing, input)}
          onClose={(result) => closeEditing(editing, result)}
        />
      )}
      {timing && (
        <StartDialog
          key={timing.item.id}
          start={timing.start}
          minutes={timing.item.content.minutes}
          isManual={timing.isManual}
          usable={planAt(minuteOn(clock, day)).usable}
          openerId={timing.openerId}
          onChange={(next) => {
            setToast(null);
            const { after } = changeStart(timing, next);
            setTiming({ ...timing, change: { before: timing.change.before, after } });
          }}
          onAuto={() => returnToAuto(timing)}
          onClose={(next, isUnusable) => closeTiming(timing, next, isUnusable)}
        />
      )}
      <div className="visually-hidden" role="status">
        <span key={spoken.id}>{spoken.text}</span>
      </div>
    </div>
  );
}
