import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import type { Item, Task } from '../todo/items';
import type { PlannedTask, TaskState } from '../todo/plan';
import type { Span } from '../todo/schedule';
import { formatClock, formatMinutes } from '../todo/time';
import { DoneCheck } from './DoneCheck';
import { Icon, type IconName } from './Icon';

/** 項目の中の部品。フォーカスを移すときに、この id で探す */
export const blockButtonId = (itemId: string) => `block-${itemId}`;
export const skipButtonId = (itemId: string) => `skip-${itemId}`;
export const timeButtonId = (itemId: string) => `time-${itemId}`;
export const doneButtonId = (itemId: string) => `done-${itemId}`;

const NUDGE_MINUTES = 5;
const FAST_NUDGE_MINUTES = 15;

/** タスクの面の色と、時間の横に出す印と文字 */
const STATES: Partial<Record<TaskState, { className: string; icon?: IconName; text?: string }>> = {
  done: { className: 'done' },
  late: { className: 'late', icon: 'clock', text: '時間を過ぎました' },
  overlap: { className: 'hit', icon: 'warn', text: '重なり' },
  outside: { className: 'hit', icon: 'warn', text: '使える時間の外' },
  manual: { className: 'manual', text: '手で動かした' },
};

export interface BlockActions {
  onEdit: (item: Item, openerId: string) => void;
  onDrop: (item: Item) => void;
  onDone: (item: Task) => void;
  /** 左の時刻を押した */
  onTime: (task: PlannedTask, openerId: string) => void;
  /** 左の時刻で ↑↓ を押した。`minutes` だけ動かす */
  onNudge: (item: Task, minutes: number) => void;
}

interface TimeBlockProps extends BlockActions, Span {
  item: Item;
  /** 予定なら undefined */
  task: PlannedTask | undefined;
  /** ほかと横に並んで、細くなっている */
  isNarrow: boolean;
  isNew: boolean;
  isLocked: boolean;
  isDragged: boolean;
  style: CSSProperties;
  onPress: (event: PointerEvent, item: Task, start: number) => void;
}

/** 時間割の1件。横に並んでも、部品は作り直さず、置き場所だけを変える */
export function TimeBlock(props: TimeBlockProps) {
  const { item, task, start, end, isNarrow, isNew, isLocked, isDragged, style } = props;
  const { onEdit, onDrop, onDone, onTime, onNudge, onPress } = props;
  const { id, content } = item;
  const state = task?.state ? STATES[task.state] : undefined;
  const isDone = task?.state === 'done';
  const live = isDone ? undefined : task;
  const className = [
    'block',
    task && 'task',
    state?.className,
    isNarrow && 'narrow',
    isNew && 'new',
    isDragged && 'dragged',
  ]
    .filter(Boolean)
    .join(' ');

  const nudge = (event: KeyboardEvent, task: Task) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const minutes = event.shiftKey ? FAST_NUDGE_MINUTES : NUDGE_MINUTES;
    onNudge(task, event.key === 'ArrowUp' ? -minutes : minutes);
  };

  return (
    <li
      data-block={id}
      className={className}
      style={style}
      onPointerDown={live && ((event) => onPress(event, live.item, start))}
    >
      {live ? (
        <button
          type="button"
          id={timeButtonId(id)}
          className={isLocked ? 'handle locked' : 'handle'}
          title={
            isLocked ? '確定済み。押すと時刻を変えられます' : '上下に動かすか、押して時刻を変える'
          }
          aria-haspopup="dialog"
          aria-label={`${content.name}、${formatClock(start)}から。時刻を変える`}
          onClick={() => onTime(live, timeButtonId(id))}
          onKeyDown={(event) => nudge(event, live.item)}
        >
          <span>{formatClock(start)}</span>
          <Icon name={isLocked ? 'lock' : 'grip'} small />
        </button>
      ) : (
        !isNarrow && (
          <span className="block-time" aria-hidden="true">
            {formatClock(start)}
          </span>
        )
      )}
      {task && (
        <DoneCheck
          id={doneButtonId(id)}
          name={content.name}
          checked={isDone}
          onSwitch={() => onDone(task.item)}
        />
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
          {state?.text && (
            <span className="block-state">
              {state.icon && <Icon name={state.icon} small />}
              {state.text}
            </span>
          )}
        </span>
      </button>
      {!isDone && (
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
      )}
    </li>
  );
}
