import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import type { Item } from '../todo/items';
import type { Plan, TaskState } from '../todo/plan';
import { arrangeColumns, type Span } from '../todo/schedule';
import { formatClock, formatMinutes } from '../todo/time';
import { type Clock, useMinute } from './clock';
import { DayRange } from './DayRange';
import { Icon, type IconName } from './Icon';
import { createTimeScale, type TimeScale } from './timeScale';

export const blockButtonId = (itemId: string) => `block-${itemId}`;
export const skipButtonId = (itemId: string) => `skip-${itemId}`;

const HOUR = 60;
const LINE_HEIGHT = 20;
/** これより短い空きには、文字を出さない */
const MIN_GAP_MINUTES = 15;
const MIN_GAP_HEIGHT = 24;
const TALL_GAP_HEIGHT = 200;

/** タスクの面の色と、時間の横に出す印と文字 */
const STATES: Partial<Record<TaskState, { className: string; icon: IconName; text: string }>> = {
  late: { className: 'late', icon: 'clock', text: '時間を過ぎました' },
  overlap: { className: 'hit', icon: 'warn', text: '重なり' },
  outside: { className: 'hit', icon: 'warn', text: '使える時間の外' },
};

/** 名前のほかに要る高さ。横に並んで細くなったものは、部品が縦に並ぶ */
function extraHeight(columns: number, width: number): number {
  if (columns === 1) return 28;
  const columnWidth = width / columns;
  return columnWidth < 98 ? 180 : columnWidth < 150 ? 136 : 122;
}

/** 画面で測った値。幅が分からないうちは0 */
interface Measured {
  width: number;
  /** 項目の番号ごとの、名前の行数 */
  lines: Record<string, number>;
}

/** 前に描いたときの、いまの線と軸。見ていた時刻を保つために使う */
interface Drawn {
  scale: TimeScale;
  /** スクロールしていないときの、軸の上端の位置 */
  top: number;
  /** 見えている範囲の上端 */
  viewTop: number;
  now: number;
  day: number;
}

interface TimetableProps {
  clock: Clock;
  day: number;
  /** 書いている途中か、編集の途中。勝手にスクロールしない */
  busy: boolean;
  planAt: (now: number) => Plan;
  /** 選んだばかりの項目。見えるまで、最小限だけスクロールする */
  reveal: { itemId: string } | null;
  /** いま書いた項目。少しの間、目立たせる */
  newId: string | null;
  isPhone: boolean;
  /** 上と下に固定した部分。スマホだけで使う */
  topRef: RefObject<HTMLElement | null>;
  bottomRef: RefObject<HTMLElement | null>;
  /** 前に見ていた位置。なければ、いまの線が見える所を出す */
  initialScroll: number | undefined;
  onEdit: (item: Item, openerId: string) => void;
  onDrop: (item: Item) => void;
  onUsable: (usable: Span) => void;
}

export function Timetable(props: TimetableProps) {
  const { clock, day, busy, planAt, reveal, newId, isPhone, topRef, bottomRef } = props;
  const { initialScroll, onEdit, onDrop, onUsable } = props;
  const now = useMinute(clock, day);
  const plan = planAt(now);
  const { usable } = plan;
  const rootRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const drawn = useRef<Drawn>(null);
  /** 最後に見ていた位置。時間割が短くなると、描いた時点でブラウザがスクロールを詰めてしまう */
  const lastScroll = useRef(0);
  const lastReveal = useRef(reveal);
  const [measured, setMeasured] = useState<Measured>({ width: 0, lines: {} });
  /** 測った値で描いてあるか。違えば、すぐに描き直すので、スクロールの位置はまだ決めない */
  const isSettled = useRef(false);
  const [resizes, remeasure] = useReducer((count: number) => count + 1, 0);

  const blocks = useMemo(() => {
    const columns = arrangeColumns(plan.blocks);
    return plan.blocks
      .map((block, i) => {
        const { column = 0, columns: count = 1 } = columns[i] ?? {};
        const nameHeight = (measured.lines[block.item.id] ?? 1) * LINE_HEIGHT;
        return {
          ...block,
          column,
          columns: count,
          minHeight: nameHeight + extraHeight(count, measured.width),
        };
      })
      .sort((a, b) => a.start - b.start || a.column - b.column);
  }, [plan.blocks, measured]);

  // 使える時間、いま、すべての項目が入る範囲を、1時間単位に広げる
  const from =
    Math.floor(Math.min(usable.start, now, ...blocks.map((block) => block.start)) / HOUR) * HOUR;
  const to =
    Math.ceil(Math.max(usable.end, now, ...blocks.map((block) => block.end)) / HOUR) * HOUR;
  const scale = useMemo(() => createTimeScale(from, to, blocks), [from, to, blocks]);

  useEffect(() => {
    window.addEventListener('resize', remeasure);
    return () => window.removeEventListener('resize', remeasure);
  }, []);

  // 名前が折り返す行数を測り、違っていたら、高さを直して描き直す
  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    const next: Measured = { width: timeline.clientWidth, lines: {} };
    for (const block of timeline.querySelectorAll<HTMLElement>('[data-block]')) {
      const height = block.querySelector<HTMLElement>('.name')?.offsetHeight ?? 0;
      next.lines[block.dataset.block ?? ''] = Math.max(1, Math.round(height / LINE_HEIGHT));
    }
    isSettled.current = JSON.stringify(next) === JSON.stringify(measured);
    if (!isSettled.current) setMeasured(next);
  }, [blocks, measured, resizes]);

  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    const root = rootRef.current;
    if (!timeline || !root || !isSettled.current) return;

    const scroller = isPhone ? document.documentElement : root;
    const viewTop =
      (isPhone ? topRef.current : root)?.getBoundingClientRect()[isPhone ? 'bottom' : 'top'] ?? 0;
    const viewBottom = isPhone
      ? (bottomRef.current?.getBoundingClientRect().top ?? window.innerHeight)
      : root.getBoundingClientRect().bottom;
    const top = timeline.getBoundingClientRect().top + scroller.scrollTop;
    timeline.classList.add('settled');
    const before = drawn.current;
    drawn.current = { scale, top, viewTop, now, day };
    const revealed = lastReveal.current === reveal ? null : reveal;
    lastReveal.current = reveal;

    const showNow = () => {
      const y = top + scale.y(now) - viewTop;
      scroller.scrollTop = y < window.innerHeight * 0.4 ? 0 : y - 90;
    };
    if (!before || before.day !== day) {
      if (!before && initialScroll !== undefined) scroller.scrollTop = initialScroll;
      else showNow();
      return;
    }

    /** いまの線が、見えている範囲にあるか */
    const seesNow = (at: Drawn) => {
      const y = at.top + at.scale.y(at.now) - scroller.scrollTop;
      return y >= viewTop + 4 && y <= viewBottom - 12;
    };
    const sawNow = seesNow(before);
    // 一番上に見えていた時刻を、同じ高さに残す。上の判定の高さが変わった分も打ち消す
    const isAtEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    const scrolled = isAtEnd
      ? Math.max(scroller.scrollTop, lastScroll.current)
      : scroller.scrollTop;
    const seen = before.viewTop + scrolled - before.top;
    if (seen > 0 && seen < before.scale.height) {
      const moved = top + scale.y(before.scale.time(seen)) - (before.viewTop + scroller.scrollTop);
      if (Math.abs(moved) > 0.5) scroller.scrollTop += moved;
    }
    const chosen = revealed && blocks.find(({ item }) => item.id === revealed.itemId);
    if (chosen) {
      const offset = top - scroller.scrollTop;
      const above = offset + scale.y(chosen.start) - (viewTop + 8);
      const below = offset + scale.y(chosen.end) - (viewBottom - 8);
      if (above < 0) scroller.scrollTop += above;
      else if (below > 0) scroller.scrollTop += Math.min(below, above);
    }
    if (before.now !== now && sawNow && !busy && !seesNow(drawn.current)) showNow();
  });

  useEffect(() => {
    const target = isPhone ? window : rootRef.current;
    const keep = () => {
      lastScroll.current = (isPhone ? document.documentElement : rootRef.current)?.scrollTop ?? 0;
    };
    target?.addEventListener('scroll', keep, { passive: true });
    return () => target?.removeEventListener('scroll', keep);
  }, [isPhone]);

  const hours: number[] = [];
  for (let time = from; time <= to; time += HOUR) hours.push(time);
  const labels = blocks.filter((block) => block.columns === 1).map((block) => scale.y(block.start));
  /** 項目の時刻と重なる所は、1時間ごとの時刻を省く */
  const isCovered = (y: number) => labels.some((label) => y > label - 6 && y < label + 34);

  const gaps = plan.free
    .map(({ start, end }) => ({
      minutes: end - start,
      top: scale.y(start),
      height: scale.y(end) - scale.y(start),
    }))
    .filter(({ minutes, height }) => minutes >= MIN_GAP_MINUTES && height >= MIN_GAP_HEIGHT);

  const Root = isPhone ? 'main' : 'section';
  return (
    <Root className="today" aria-label="今日やること" ref={rootRef}>
      <DayRange day={usable} onChange={onUsable} />
      <div className="timeline" ref={timelineRef} style={{ height: scale.height }}>
        <div aria-hidden="true">
          {hours.map((time) => (
            <div key={time} className="hour" style={{ top: scale.y(time) }}>
              {!isCovered(scale.y(time)) && <span>{formatClock(time)}</span>}
            </div>
          ))}
          {to > usable.end && (
            <div
              className="after-hours"
              style={{ top: scale.y(usable.end), height: scale.height - scale.y(usable.end) }}
            />
          )}
        </div>
        {gaps.map(({ minutes, top, height }) => (
          <p
            key={top}
            className={height > TALL_GAP_HEIGHT ? 'gap tall' : 'gap'}
            style={{ top, height }}
          >
            <span>空き {formatMinutes(minutes)}</span>
          </p>
        ))}
        <div className="now" style={{ top: scale.y(now) }}>
          <span>いま</span>
        </div>
        {blocks.length > 0 && (
          <ul aria-label="時間割">
            {blocks.map(({ item, task, start, end, column, columns }) => {
              const { id, content } = item;
              const state = task?.state && STATES[task.state];
              const isNarrow = columns > 1;
              const top = scale.y(start);
              const style = {
                top: top + 1,
                height: scale.y(end) - top - 1,
                '--left': `${(column / columns) * 100}%`,
                '--width': `${100 / columns}%`,
              } as CSSProperties;
              return (
                <li
                  key={id}
                  data-block={id}
                  className={`block ${task ? 'task' : ''} ${state?.className ?? ''} ${
                    isNarrow ? 'narrow' : ''
                  } ${id === newId ? 'new' : ''}`}
                  style={style}
                >
                  {!isNarrow && (
                    <span className="block-time" aria-hidden="true">
                      {formatClock(start)}
                    </span>
                  )}
                  <button
                    type="button"
                    id={blockButtonId(id)}
                    className="block-name"
                    title="名前や時間を直す"
                    aria-haspopup="dialog"
                    onClick={() => onEdit(item, blockButtonId(id))}
                  >
                    <span className="name">{content.name}</span>
                    <span className="block-meta">
                      <span className="block-span">
                        {!task || isNarrow
                          ? `${formatClock(start)}–${formatClock(end)}`
                          : `${content.estimated ? '仮 ' : ''}${formatMinutes(content.minutes)}`}
                      </span>
                      {state && (
                        <span className="block-state">
                          <Icon name={state.icon} small />
                          {state.text}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    id={skipButtonId(id)}
                    className="button skip"
                    title="今日から外す。一覧には残ります"
                    aria-label={`${content.name}を今日から外す`}
                    onClick={() => onDrop(item)}
                  >
                    <span>外す</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Root>
  );
}
