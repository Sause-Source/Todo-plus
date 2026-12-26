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
import type { Task } from '../todo/items';
import type { Plan } from '../todo/plan';
import { arrangeColumns, type Span } from '../todo/schedule';
import { formatClock } from '../todo/time';
import { type Clock, useMinute } from './clock';
import { DayRange } from './DayRange';
import { gapLabels } from './gaps';
import { type BlockActions, TimeBlock } from './TimeBlock';
import { createTimeScale, type TimeScale } from './timeScale';
import { useBlockDrag } from './useBlockDrag';

const HOUR = 60;
const LINE_HEIGHT = 20;
const TALL_GAP_HEIGHT = 200;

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
  /** 項目の番号ごとの、中身が収まる高さ。細くて、時間や状態が折り返すと高くなる */
  heights: Record<string, number>;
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

interface TimetableProps extends BlockActions {
  clock: Clock;
  day: number;
  /** 書く、直す、引く途中。勝手にスクロールしない */
  busy: boolean;
  /** 引いている間の「いま」。間は、いまの線だけを動かし、残りは動かさない */
  heldNow: number | undefined;
  planAt: (now: number) => Plan;
  isLocked: boolean;
  /** 選んだか、時刻を変えたばかりの項目。見えるまで、最小限だけスクロールする */
  reveal: { itemId: string } | null;
  /** いま書いた項目。少しの間、目立たせる */
  newId: string | null;
  isPhone: boolean;
  /** 上と下に固定した部分。スマホだけで使う */
  topRef: RefObject<HTMLElement | null>;
  bottomRef: RefObject<HTMLElement | null>;
  /** 前に見ていた位置。なければ、いまの線が見える所を出す */
  initialScroll: number | undefined;
  onUsable: (usable: Span) => void;
  onDragStart: () => void;
  /** 引き終えた。取り消したか、元と同じ時刻なら null */
  onDragEnd: (item: Task, start: number | null) => void;
  /** 確定しているのに引いた */
  onRefuse: () => void;
}

export function Timetable(props: TimetableProps) {
  const { clock, day, busy, planAt, reveal, newId, isPhone, topRef, bottomRef } = props;
  const { heldNow, isLocked, initialScroll, onUsable, onDragStart, onDragEnd, onRefuse } = props;
  const { onEdit, onDrop, onDone, onTime, onNudge } = props;
  const lineNow = useMinute(clock, day);
  const now = heldNow ?? lineNow;
  const plan = planAt(now);
  const { usable } = plan;
  const rootRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const drawn = useRef<Drawn>(null);
  /** 最後に見ていた位置。時間割が短くなると、描いた時点でブラウザがスクロールを詰めてしまう */
  const lastScroll = useRef(0);
  const lastReveal = useRef(reveal);
  const [measured, setMeasured] = useState<Measured>({ width: 0, lines: {}, heights: {} });
  /** 測った値で描いてあるか。違えば、すぐに描き直すので、スクロールの位置はまだ決めない */
  const isSettled = useRef(false);
  const [resizes, remeasure] = useReducer((count: number) => count + 1, 0);

  const blocks = useMemo(() => {
    const columns = arrangeColumns(plan.blocks);
    return plan.blocks
      .map((block, i) => {
        const { column = 0, columns: count = 1 } = columns[i] ?? {};
        const { id } = block.item;
        const nameHeight = (measured.lines[id] ?? 1) * LINE_HEIGHT;
        const lowest = nameHeight + extraHeight(count, measured.width);
        return {
          ...block,
          column,
          columns: count,
          minHeight: Math.max(lowest, measured.heights[id] ?? 0),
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

  /** スクロールする要素と、上下に固定した部分に隠れていない範囲 */
  const viewOf = (root: HTMLElement) => {
    if (!isPhone) {
      const { top, bottom } = root.getBoundingClientRect();
      return { scroller: root as Element, top, bottom };
    }
    return {
      scroller: document.documentElement as Element,
      top: topRef.current?.getBoundingClientRect().bottom ?? 0,
      bottom: bottomRef.current?.getBoundingClientRect().top ?? window.innerHeight,
    };
  };
  const { dragged, press } = useBlockDrag({
    timelineRef,
    usable,
    isLocked,
    getScale: () => drawn.current?.scale,
    getView: () => rootRef.current && viewOf(rootRef.current),
    onStart: onDragStart,
    onEnd: onDragEnd,
    onRefuse,
  });

  useEffect(() => {
    window.addEventListener('resize', remeasure);
    return () => window.removeEventListener('resize', remeasure);
  }, []);

  // 名前が折り返す行数と、中身の高さを測り、違っていたら、高さを直して描き直す
  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    const next: Measured = { width: timeline.clientWidth, lines: {}, heights: {} };
    for (const block of timeline.querySelectorAll<HTMLElement>('[data-block]')) {
      const id = block.dataset.block ?? '';
      const height = block.querySelector<HTMLElement>('.name')?.offsetHeight ?? 0;
      next.lines[id] = Math.max(1, Math.round(height / LINE_HEIGHT));
      const parts = block.matches('.narrow')
        ? block.children
        : block.querySelectorAll('.block-meta');
      const { top } = block.getBoundingClientRect();
      const bottoms = [...parts].map((part) => part.getBoundingClientRect().bottom - top);
      // 枠と、項目どうしの間の分を足す
      next.heights[id] = Math.ceil(Math.max(0, ...bottoms)) + 3;
    }
    isSettled.current = JSON.stringify(next) === JSON.stringify(measured);
    if (!isSettled.current) setMeasured(next);
  }, [blocks, measured, resizes]);

  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    const root = rootRef.current;
    if (!timeline || !root || !isSettled.current) return;

    const view = viewOf(root);
    const { scroller } = view;
    const [viewTop, viewBottom] = [view.top, view.bottom];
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
  const labels = blocks
    .filter((block) => block.columns === 1)
    .map(({ start, task }) => ({
      y: scale.y(start),
      // 動かせる時刻は、下に矢印が付く分だけ高い
      ...(task && task.state !== 'done' ? { above: 10, below: 52 } : { above: 6, below: 34 }),
    }));
  /** 項目の時刻と重なる所は、1時間ごとの時刻を省く */
  const isCovered = (y: number) =>
    labels.some((label) => y > label.y - label.above && y < label.y + label.below);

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
        {gapLabels(plan.free, blocks, scale).map(({ text, top, height }) => (
          <p
            key={top}
            className={height > TALL_GAP_HEIGHT ? 'gap tall' : 'gap'}
            style={{ top, height }}
          >
            <span>{text}</span>
          </p>
        ))}
        <div className="now" style={{ top: scale.y(lineNow) }}>
          <span>いま</span>
        </div>
        {blocks.length > 0 && (
          <ul aria-label="時間割">
            {blocks.map(({ item, task, start, end, column, columns }) => {
              const { id } = item;
              const isDragged = dragged?.itemId === id;
              const shownStart = isDragged ? dragged.start : start;
              const style = {
                top: scale.y(shownStart) + 1,
                height: scale.y(end) - scale.y(start) - 1,
                '--left': `${(column / columns) * 100}%`,
                '--width': `${100 / columns}%`,
              } as CSSProperties;
              return (
                <TimeBlock
                  key={id}
                  item={item}
                  task={task}
                  start={shownStart}
                  end={shownStart + end - start}
                  isNarrow={columns > 1}
                  isNew={id === newId}
                  isLocked={isLocked}
                  isDragged={isDragged}
                  style={style}
                  onPress={press}
                  onEdit={onEdit}
                  onDrop={onDrop}
                  onDone={onDone}
                  onTime={onTime}
                  onNudge={onNudge}
                />
              );
            })}
          </ul>
        )}
      </div>
    </Root>
  );
}
