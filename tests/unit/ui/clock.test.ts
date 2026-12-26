import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { dayOf } from '../../../src/todo/days';
import { createClock } from '../../../src/ui/clock';

const at = (hours: number, minutes = 0) => hours * 60 + minutes;

describe('R6: 時計', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 9, 10, 40));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('分の変わり目に合わせて、1分に1回だけ知らせる', () => {
    const clock = createClock();
    const listener = vi.fn();
    const stop = clock.subscribe(listener);
    expect(clock.getMinute()).toBe(at(9, 10));
    vi.advanceTimersByTime(19_000);
    expect(listener).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_100);
    expect(clock.getMinute()).toBe(at(9, 11));
    vi.advanceTimersByTime(60_000);
    expect(clock.getMinute()).toBe(at(9, 12));
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([
    ['ページが見えるようになった', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['フォーカスが戻った', () => window.dispatchEvent(new Event('focus'))],
    ['通信が戻った', () => window.dispatchEvent(new Event('online'))],
  ])('%sときは、待たずに合わせる', (_, wake) => {
    const clock = createClock();
    const stop = clock.subscribe(() => undefined);
    vi.setSystemTime(new Date(2026, 5, 10, 15, 30));
    expect(clock.getMinute()).toBe(at(9, 10));
    wake();
    expect(clock.getMinute()).toBe(at(15, 30));
    stop();
  });

  test('操作の前に合わせると、待たずに合い、変わったときだけ知らせる', () => {
    const clock = createClock();
    const listener = vi.fn();
    const stop = clock.subscribe(listener);
    vi.setSystemTime(new Date(2026, 5, 10, 9, 14));
    clock.refresh();
    expect(clock.getMinute()).toBe(at(9, 14));
    clock.refresh();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  test('日付が前の日に戻ったら、日付は戻さず、時刻だけを合わせる', () => {
    const clock = createClock();
    const stop = clock.subscribe(() => undefined);
    vi.setSystemTime(new Date(2026, 5, 9, 20, 0));
    window.dispatchEvent(new Event('focus'));
    expect(clock.getDay()).toBe(dayOf(new Date(2026, 5, 10)));
    expect(clock.getMinute()).toBe(at(20));
    stop();
  });
});
