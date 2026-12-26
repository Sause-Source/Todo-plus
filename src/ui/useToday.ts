import { useEffect, useState } from 'react';
import { onWake } from './wake';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** 端末の今日の日付を、続き番号にする */
function dayNumber(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
}

/** 今日の日付。操作の途中（busy）に日付が変わったら、終わるまで前の日のままにする */
export function useToday(busy: boolean): string {
  const [today, setToday] = useState(dayNumber);
  const [shown, setShown] = useState(today);
  if (!busy && shown !== today) setShown(today);

  useEffect(() => {
    let timer: number;
    const check = () => {
      // 海外への移動などで端末の日付が戻っても、前の日には戻さない
      setToday((last) => Math.max(last, dayNumber()));
      window.clearTimeout(timer);
      timer = window.setTimeout(check, MINUTE_MS - (Date.now() % MINUTE_MS) + 20);
    };
    check();
    const stopWatching = onWake(check);
    return () => {
      window.clearTimeout(timer);
      stopWatching();
    };
  }, []);

  const date = new Date(shown * DAY_MS);
  const weekday = '日月火水木金土'[date.getUTCDay()];
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日（${weekday}）`;
}
