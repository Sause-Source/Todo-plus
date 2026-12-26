import { useId, useState } from 'react';
import { END_BEFORE_START } from '../todo/parts';
import type { Span } from '../todo/schedule';
import { ClockInput } from './ClockInput';
import { ErrorText } from './ErrorText';
import { usePaused } from './usePaused';

interface DayRangeProps {
  day: Span;
  onChange: (day: Span) => void;
}

/** 「使える時間」のはじまりとおわり。使えない組み合わせの間は、入れた値を欄にだけ残す */
export function DayRange({ day, onChange }: DayRangeProps) {
  const [typed, setTyped] = useState<Span | null>(null);
  const errorId = useId();
  const { start, end } = typed ?? day;
  const isPaused = usePaused(typed && `${start}-${end}`);

  const change = (next: Span) => {
    const isUsable = next.start < next.end;
    setTyped(isUsable ? null : next);
    if (isUsable) onChange(next);
  };

  return (
    <div className="day-range">
      <div className="clock-line">
        使える時間
        <ClockInput
          aria-label="1日のはじまり"
          value={start}
          onChange={(value) => change({ start: value, end })}
        />
        <span>〜</span>
        <ClockInput
          aria-label="1日のおわり"
          aria-invalid={isPaused}
          aria-describedby={isPaused ? errorId : undefined}
          value={end}
          onChange={(value) => change({ start, end: value })}
        />
      </div>
      {isPaused && <ErrorText id={errorId} message={END_BEFORE_START} />}
    </div>
  );
}
