import { useEffect, useId, useRef, type RefObject } from 'react';
import { EVERY_DAY, weekdayName } from '../todo/days';
import type { PartKind } from '../todo/draft';
import {
  END_BEFORE_START,
  leaveTime,
  type Parts,
  type PartsReading,
  setEnd,
  setStart,
  setWeekdays,
  stepTime,
  switchClock,
  switchRepeat,
  toggleWeekday,
  typeTime,
} from '../todo/parts';
import { ClockInput } from './ClockInput';
import { ErrorText } from './ErrorText';
import { Icon } from './Icon';
import { TimeField } from './TimeField';
import { useIsPhone } from './useIsPhone';
import { usePaused } from './usePaused';

function SettingSwitch(props: { labelId: string; checked: boolean; onSwitch: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={props.checked}
      aria-labelledby={props.labelId}
      onClick={props.onSwitch}
    >
      <span />
    </button>
  );
}

interface PartsFieldsProps {
  parts: Parts;
  reading: PartsReading;
  /** 追加か「閉じる」を押したときに見つかった、間違いのある場所 */
  wrong: 'text' | 'time' | 'end' | null;
  timeRef: RefObject<HTMLInputElement | null>;
  endRef: RefObject<HTMLInputElement | null>;
  /** 「時刻を決める」を初めて入れたときのはじまり */
  suggestStart: (minutes: number) => number;
  onTouch: (kind: PartKind, change: (parts: Parts) => Parts) => void;
  /** 使えない値のまま、時間の欄を離れた */
  onLeaveWrongTime: () => void;
}

/** 時間、くり返す、時刻の部品。追加と編集で同じものを、同じ並びで使う */
export function PartsFields(props: PartsFieldsProps) {
  const { parts, reading, wrong, timeRef, endRef, suggestStart, onTouch, onLeaveWrongTime } = props;
  const isPhone = useIsPhone();
  const id = useId();
  const clockRowRef = useRef<HTMLDivElement>(null);
  const { start, end, repeat, endError } = reading;
  const hasClock = start !== null;

  const isPaused = usePaused(endError === END_BEFORE_START ? `${start}-${end}` : null);
  // 文の間違いとして出しているときは、同じ理由を2か所に出さない
  const showsEndError =
    wrong !== 'text' && (wrong === 'end' || isPaused || endError !== END_BEFORE_START);
  const endErrorId = endError && showsEndError ? `${id}-end` : undefined;
  const timeErrorId = reading.error && wrong === 'time' ? `${id}-time` : undefined;

  // 低い画面でも、開いた時刻の欄が見えるようにする
  const hadClock = useRef(hasClock);
  useEffect(() => {
    if (hasClock && !hadClock.current) clockRowRef.current?.scrollIntoView({ block: 'nearest' });
    hadClock.current = hasClock;
  }, [hasClock]);

  const time = (
    <TimeField
      field={parts.time.field}
      reading={reading}
      errorId={timeErrorId}
      inputRef={timeRef}
      onType={(text) => onTouch('time', (current) => typeTime(current, text))}
      onLeave={() => {
        if (parts.time.field === null) return;
        onTouch('time', leaveTime);
        if (reading.error) onLeaveWrongTime();
      }}
      onStep={(direction) => onTouch('time', (current) => stepTime(current, direction))}
    />
  );
  const timeError = timeErrorId && reading.error && (
    <ErrorText id={timeErrorId} message={reading.error} />
  );

  const isDaily = repeat?.length === 7;
  const allDays = repeat && (
    <button
      type="button"
      className="button plain"
      onClick={() => onTouch('repeat', (current) => setWeekdays(current, isDaily ? [] : EVERY_DAY))}
    >
      {isDaily ? '曜日を選び直す' : '毎日にする'}
    </button>
  );
  const repeatPart = (
    <div className="part">
      <span className="part-label" id={`${id}-repeat`}>
        くり返す
      </span>
      <SettingSwitch
        labelId={`${id}-repeat`}
        checked={repeat !== null}
        onSwitch={() => onTouch('repeat', switchRepeat)}
      />
      {isPhone && allDays}
    </div>
  );
  const repeatHint = hasClock
    ? ['この曜日の時間割に入ります', '曜日を選ばないと、今日だけの予定になります']
    : ['この曜日に、自動で選ばれます', '終わっても一覧に残ります。自動では選ばれません'];
  const weekdays = repeat && (
    <div className="weekdays-part">
      <div className="weekdays-line">
        <div className="weekdays" role="group" aria-label="くり返す曜日">
          {EVERY_DAY.map((weekday) => (
            <button
              key={weekday}
              type="button"
              role="checkbox"
              aria-checked={repeat.includes(weekday)}
              aria-label={`${weekdayName(weekday)}曜日`}
              onClick={() => onTouch('repeat', (current) => toggleWeekday(current, weekday))}
            >
              {weekdayName(weekday)}
              <span>
                <Icon name="check" />
              </span>
            </button>
          ))}
        </div>
        {!isPhone && allDays}
      </div>
      <p className="hint">{repeatHint[repeat.length ? 0 : 1]}</p>
    </div>
  );

  const clockPart = (
    <div className="part">
      <span className="part-label" id={`${id}-clock`}>
        時刻を決める
      </span>
      <SettingSwitch
        labelId={`${id}-clock`}
        checked={hasClock}
        onSwitch={() =>
          onTouch('clock', (current) => switchClock(current, suggestStart(reading.minutes)))
        }
      />
      {!hasClock && <span className="hint clock-hint">授業や食事など</span>}
    </div>
  );
  const clockRow = hasClock && (
    <div className="clock-part" ref={clockRowRef}>
      <div className="clock-line">
        <ClockInput
          aria-label="はじまりの時刻"
          value={start}
          onChange={(value) => onTouch('clock', (current) => setStart(current, value))}
        />
        <span>〜</span>
        <ClockInput
          inputRef={endRef}
          aria-label="おわりの時刻"
          aria-invalid={endErrorId !== undefined}
          aria-describedby={endErrorId}
          value={end}
          onChange={(value) => onTouch('end', (current) => setEnd(current, value))}
        />
      </div>
      {endErrorId && endError && <ErrorText id={endErrorId} message={endError} />}
    </div>
  );

  return isPhone ? (
    <div className="parts" data-enter-submits>
      {time}
      {timeError}
      {repeatPart}
      {weekdays}
      {clockPart}
      {clockRow}
    </div>
  ) : (
    <div className="parts" data-enter-submits>
      <div className="parts-line">
        {time}
        {repeatPart}
        {clockPart}
      </div>
      {timeError}
      {weekdays}
      {clockRow}
    </div>
  );
}
