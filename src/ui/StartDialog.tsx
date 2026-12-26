import { useId, useRef, useState } from 'react';
import type { Span } from '../todo/schedule';
import { formatClock } from '../todo/time';
import { ClockInput } from './ClockInput';
import { Dialog } from './Dialog';
import { ErrorText } from './ErrorText';
import { handleFormEnter } from './forms';
import { usePaused } from './usePaused';

interface StartDialogProps {
  /** 開いたときの始まり */
  start: number;
  minutes: number;
  /** 手で決めてある。「自動に戻す」を出す */
  isManual: boolean;
  usable: Span;
  /** 押したボタンの id */
  openerId: string;
  /** 使える値に変えるたびに呼ぶ。使えない値になったら、開いたときの始まりを渡す */
  onChange: (start: number) => void;
  onAuto: () => void;
  /** 使えない値のまま閉じたら、isUnusable */
  onClose: (start: number, isUnusable: boolean) => void;
}

/** 左の時刻を押したときの、「はじめる時刻」の欄 */
export function StartDialog(props: StartDialogProps) {
  const { start, minutes, isManual, usable, openerId, onChange, onAuto, onClose } = props;
  const [typed, setTyped] = useState(start);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const last = usable.end - minutes;
  const isUsable = (time: number) => time === start || (time >= usable.start && time <= last);
  const isWrong = !isUsable(typed);
  const isPaused = usePaused(isWrong ? `${typed}` : null);
  const showsError = isWrong && (isSubmitted || isPaused);
  const close = () => onClose(isWrong ? start : typed, isWrong);

  return (
    <Dialog
      label="はじめる時刻"
      className="start"
      openerId={openerId}
      onOpen={() => inputRef.current?.focus({ preventScroll: true })}
      onClose={close}
    >
      <form
        noValidate
        onKeyDown={handleFormEnter}
        onSubmit={(event) => {
          event.preventDefault();
          setIsSubmitted(true);
          if (isWrong) inputRef.current?.focus();
          else close();
        }}
      >
        <div className="start-line">
          <label className="clock-line">
            はじめる時刻
            <ClockInput
              inputRef={inputRef}
              aria-invalid={showsError}
              aria-describedby={showsError ? errorId : undefined}
              value={typed}
              onChange={(time) => {
                setIsSubmitted(false);
                setTyped(time);
                onChange(isUsable(time) ? time : start);
              }}
            />
          </label>
          {isManual && (
            <button type="button" className="button" onClick={onAuto}>
              自動に戻す
            </button>
          )}
          <button type="button" className="button sub" onClick={close}>
            閉じる
          </button>
        </div>
        {showsError && (
          <ErrorText
            id={errorId}
            message={
              `使える時間は ${formatClock(usable.start)}〜${formatClock(usable.end)} です` +
              (last >= usable.start ? `。${formatClock(last)}までの時刻にしてください` : '')
            }
          />
        )}
      </form>
    </Dialog>
  );
}
