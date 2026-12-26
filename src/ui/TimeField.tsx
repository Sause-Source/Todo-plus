import { useEffect, useId, useRef, type PointerEvent, type RefObject } from 'react';
import type { TimeReading } from '../todo/draft';
import { formatMinutes } from '../todo/time';
import { ErrorText } from './ErrorText';
import { Icon } from './Icon';

const HOLD_DELAY_MS = 450;
const HOLD_INTERVAL_MS = 110;

/**
 * 値が変わったり、押した位置にカーソルが置かれたりした後に、全体を選ぶ。
 * select() はフォーカスも移すので、もう次の部品に移っていたら何もしない。
 */
function selectSoon(input: HTMLInputElement) {
  window.setTimeout(() => {
    if (document.activeElement === input) input.select();
  });
}

interface StepButtonProps {
  label: string;
  icon: 'minus' | 'plus';
  onStep: () => void;
}

/** 押し続けると、続けて進むボタン */
function StepButton({ label, icon, onStep }: StepButtonProps) {
  const latestStep = useRef(onStep);
  const timer = useRef<number>(undefined);
  const held = useRef(false);

  useEffect(() => {
    latestStep.current = onStep;
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const stop = () => window.clearTimeout(timer.current);
  const start = (event: PointerEvent) => {
    stop();
    held.current = false;
    if (event.button) return;
    const repeatAfter = (delay: number) => {
      timer.current = window.setTimeout(() => {
        held.current = true;
        latestStep.current();
        repeatAfter(HOLD_INTERVAL_MS);
      }, delay);
    };
    repeatAfter(HOLD_DELAY_MS);
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={(event) => {
        // 押し続けた後に離したときの1回は数えない。キーで押したとき（detail が 0）は数える
        if (event.detail === 0 || !held.current) onStep();
      }}
    >
      <Icon name={icon} small />
    </button>
  );
}

interface TimeFieldProps {
  /** 欄に入力中の文字。null は、入力していない */
  field: string | null;
  reading: TimeReading;
  showError: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onType: (text: string) => void;
  onLeave: () => void;
  onStep: (direction: 1 | -1) => void;
}

/** 時間の部品。追加と編集で同じものを使う */
export function TimeField(props: TimeFieldProps) {
  const { field, reading, showError, inputRef, onType, onLeave, onStep } = props;
  const labelId = useId();
  const errorId = useId();
  const minutes = formatMinutes(reading.minutes);
  const error = showError ? reading.error : null;
  // 打っている間は、読んだ値を見せる
  const typedNote = field !== null && !reading.error ? minutes : null;
  const note = typedNote ?? (reading.estimated ? '（仮）' : null);

  return (
    <div className="time-field" data-enter-submits>
      <span className="time-label">
        <span id={labelId}>時間</span>
        {note && <small>{note}</small>}
      </span>
      <div className="stepper" role="group" aria-labelledby={labelId}>
        <StepButton label="短くする" icon="minus" onStep={() => onStep(-1)} />
        <input
          ref={inputRef}
          inputMode="numeric"
          autoComplete="off"
          maxLength={12}
          aria-label="かかる時間（分）"
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          value={field ?? minutes}
          onChange={(event) => onType(event.target.value)}
          onBlur={onLeave}
          onFocus={(event) => {
            selectSoon(event.target);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            onStep(event.key === 'ArrowUp' ? 1 : -1);
            selectSoon(event.currentTarget);
          }}
        />
        <StepButton label="長くする" icon="plus" onStep={() => onStep(1)} />
      </div>
      {error && <ErrorText id={errorId} message={error} />}
    </div>
  );
}
