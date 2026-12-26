import { useState, type ComponentProps, type RefObject } from 'react';
import { formatClock } from '../todo/time';

interface ClockInputProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  /** 0:00 からの分。null なら空にする */
  value: number | null;
  onChange: (time: number) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

/** 時刻の欄。時か分を消した途中の状態では値を知らせず、離れると前の値に戻る */
export function ClockInput({ value, onChange, inputRef, ...rest }: ClockInputProps) {
  const [isIncomplete, setIsIncomplete] = useState(false);
  const shown = value === null ? '' : formatClock(value).padStart(5, '0');
  return (
    <input
      {...rest}
      ref={inputRef}
      type="time"
      className="input clock-input"
      value={isIncomplete ? '' : shown}
      onChange={(event) => {
        const [hours, minutes] = event.target.value.split(':');
        setIsIncomplete(minutes === undefined);
        if (minutes !== undefined) onChange(Number(hours) * 60 + Number(minutes));
      }}
      onBlur={() => setIsIncomplete(false)}
    />
  );
}
