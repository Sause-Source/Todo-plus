/** 時間を書かなかったときの、仮の値 */
export const DEFAULT_MINUTES = 30;
const MAX_MINUTES = 24 * 60;
/** 1日の最後の時刻、23:59 */
export const LAST_MINUTE = MAX_MINUTES - 1;

const STEPS = [5, 10, 15, 20, 25, 30, 45, 60, 75, 90, 105, 120];
for (let minutes = 150; minutes <= MAX_MINUTES; minutes += 30) STEPS.push(minutes);

/** 「1時間30分」の形にする */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return (hours ? `${hours}時間` : '') + (rest || !hours ? `${rest}分` : '');
}

/** 0:00 からの分を「9:05」の形にする */
export const formatClock = (time: number) =>
  `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;

/** 「＋」「−」を1回押した後の値 */
export function stepMinutes(minutes: number, direction: 1 | -1): number {
  return direction > 0
    ? (STEPS.find((step) => step > minutes) ?? MAX_MINUTES)
    : (STEPS.findLast((step) => step < minutes) ?? 5);
}

/** 使えない時間なら、その理由。null は、読めなかった値 */
export function minutesError(minutes: number | null): string | null {
  if (minutes === null) return '「45」「1時間15分」のように入れてください';
  if (minutes < 1) return '時間は1分以上にしてください';
  if (minutes > MAX_MINUTES) return '時間は24時間以内にしてください';
  return null;
}
