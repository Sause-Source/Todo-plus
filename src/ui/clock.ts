import { useState, useSyncExternalStore } from 'react';
import { dayOf } from '../todo/days';
import { LAST_MINUTE } from '../todo/time';
import { onWake } from './wake';

const MINUTE_MS = 60 * 1000;

/** アプリの中で1つだけの時計。端末の時計に合わせる */
export interface Clock {
  /** 今日の日付（`dayOf` の番号） */
  getDay: () => number;
  /** 0:00 からの分 */
  getMinute: () => number;
  /** 端末の時計に、いますぐ合わせる */
  refresh: () => void;
  subscribe: (listener: () => void) => () => void;
}

export function createClock(): Clock {
  const listeners = new Set<() => void>();
  let day = 0;
  let minute = 0;
  let stop: (() => void) | null = null;

  const read = () => {
    const now = new Date();
    // 海外への移動などで端末の日付が戻っても、前の日には戻さない
    day = Math.max(day, dayOf(now));
    minute = now.getHours() * 60 + now.getMinutes();
  };
  read();
  const refresh = () => {
    const before = [day, minute];
    read();
    if (before[0] === day && before[1] === minute) return;
    for (const listener of listeners) listener();
  };

  const start = () => {
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      // 分の変わり目に合わせて起きる
      timer = window.setTimeout(check, MINUTE_MS - (Date.now() % MINUTE_MS) + 20);
      refresh();
    };
    check();
    const stopWatching = onWake(check);
    return () => {
      window.clearTimeout(timer);
      stopWatching();
    };
  };

  return {
    getDay: () => day,
    getMinute: () => minute,
    refresh,
    subscribe(listener) {
      listeners.add(listener);
      stop ??= start();
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        stop?.();
        stop = null;
      };
    },
  };
}

/** 画面に出す日付。操作の途中（busy）に日付が変わったら、終わるまで前の日のままにする */
export function useShownDay(clock: Clock, busy: boolean): number {
  const today = useSyncExternalStore(clock.subscribe, clock.getDay);
  const [shown, setShown] = useState(today);
  if (!busy && shown !== today) setShown(today);
  return shown;
}

/** `shownDay` を画面に出している間の、いまの時刻。変わると描き直す */
export const useMinute = (clock: Clock, shownDay: number) =>
  useSyncExternalStore(clock.subscribe, () => minuteOn(clock, shownDay));

/** `shownDay` を画面に出している間の、いまの時刻。もう次の日になっていれば 23:59 として扱う */
export const minuteOn = (clock: Clock, shownDay: number) =>
  clock.getDay() > shownDay ? LAST_MINUTE : clock.getMinute();
