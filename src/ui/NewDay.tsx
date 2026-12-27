import type { Ref } from 'react';
import type { Plan } from '../todo/plan';
import { type Clock, useMinute } from './clock';
import { RESET_BUTTON_ID } from './ResetButton';

const TITLE = '新しい日です。';
const textOf = (count: number) =>
  `リセットすると、前の日に選んだものだけが空になり${count ? `、くり返す${count}件が選ばれ` : ''}ます。`;
/** 選んだり外したりして数が変わっても、高さが変わらないように、一番長い文の分を空けておく */
const LONGEST = TITLE + textOf(99);

interface NewDayProps {
  ref: Ref<HTMLElement>;
  clock: Clock;
  day: number;
  planAt: (now: number) => Plan;
  /** リセットの後に選ばれている、くり返す項目の数 */
  count: number;
  /** 書いている間は、「追加」だけを青く塗る */
  isWriting: boolean;
  onReset: () => void;
}

/** 新しい日の案内。リセットするまで、上の帯の下に出す */
export function NewDay({ ref, clock, day, planAt, count, isWriting, onReset }: NewDayProps) {
  const hasFix = planAt(useMinute(clock, day)).verdict.action !== null;
  return (
    <section className="new-day" aria-label="新しい日" ref={ref}>
      <p data-longest={LONGEST}>
        <span>
          <strong>{TITLE}</strong>
          {textOf(count)}
        </span>
      </p>
      <button
        type="button"
        id={RESET_BUTTON_ID}
        className={isWriting || hasFix ? 'button line' : 'button primary'}
        onClick={onReset}
      >
        リセット
      </button>
    </section>
  );
}
