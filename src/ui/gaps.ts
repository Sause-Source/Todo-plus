import { freeSpans, type Span } from '../todo/schedule';
import { formatClock, formatMinutes } from '../todo/time';
import type { TimeScale } from './timeScale';

/** これより短い空きには、文字を出さない */
const MIN_MINUTES = 15;
const MIN_HEIGHT = 24;
/** 項目を避けて置くときの、高さの下限 */
const MIN_REST_HEIGHT = 20;

export interface GapLabel {
  text: string;
  top: number;
  height: number;
}

/**
 * 時間割に出す「空き 35分」。空きの中に、早く完了した項目（`blocks` のどれか）があれば、
 * 項目のない所のうち一番広い所に置き、いつからの空きかを足す
 */
export function gapLabels(free: Span[], blocks: Span[], scale: TimeScale): GapLabel[] {
  return free.flatMap((gap) => {
    if (gap.end - gap.start < MIN_MINUTES) return [];
    const rests = freeSpans(gap, gap.start, blocks).map(({ start, end }) => ({
      isWhole: start === gap.start && end === gap.end,
      top: scale.y(start),
      height: scale.y(end) - scale.y(start),
    }));
    const [first] = rests;
    if (!first) return [];
    const { isWhole, top, height } = rests.reduce(
      (widest, rest) => (rest.height > widest.height + 0.5 ? rest : widest),
      first,
    );
    if (height < (isWhole ? MIN_HEIGHT : MIN_REST_HEIGHT)) return [];
    const from = isWhole ? '' : `${formatClock(gap.start)}から`;
    return [{ text: `空き ${from}${formatMinutes(gap.end - gap.start)}`, top, height }];
  });
}
