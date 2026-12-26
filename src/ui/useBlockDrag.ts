import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useState,
} from 'react';
import type { Task } from '../todo/items';
import { nearestStart, type Span } from '../todo/schedule';
import type { TimeScale } from './timeScale';

/** これだけ動いたら、押したのではなく、引いたとみなす */
const DRAG_DISTANCE = 5;
/** 確定しているときに、動かさない理由を出すまでの距離 */
const REFUSE_DISTANCE = 8;
/** 見えている範囲の端に、これだけ近づいたら、自動でスクロールする */
const EDGE = 50;
const SCROLL_STEP = 8;

interface Gesture {
  item: Task;
  /** 引く前の始まり */
  start: number;
  pointerId: number;
  /** 押したときの、画面の中の高さ */
  y: number;
  /** 押した所の、項目の上端からの高さ */
  offset: number;
}

interface BlockDragOptions {
  timelineRef: RefObject<HTMLElement | null>;
  usable: Span;
  /** 確定している。引いても動かさない */
  isLocked: boolean;
  /** いま描いてある軸 */
  getScale: () => TimeScale | undefined;
  /** スクロールする要素と、その見えている範囲 */
  getView: () => { scroller: Element; top: number; bottom: number } | null;
  onStart: () => void;
  /** 離した。取り消したか、元と同じ時刻なら null */
  onEnd: (item: Task, start: number | null) => void;
  onRefuse: () => void;
}

/** 引いた後に指やボタンを離しても、その場所の部品を押したことにしない */
function swallowClick() {
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    remove();
  };
  const remove = () => {
    window.clearTimeout(timer);
    window.removeEventListener('click', stop, true);
  };
  const timer = window.setTimeout(remove, 50);
  window.addEventListener('click', stop, true);
}

/** 時間割の項目を上下に引いて動かす。左の時刻は指でもマウスでも、本体はマウスだけ */
export function useBlockDrag(options: BlockDragOptions) {
  const { timelineRef, getScale } = options;
  const [gesture, setGesture] = useState<Gesture | null>(null);
  /** 引いている間の始まり。引き始めるまでは null */
  const [start, setStart] = useState<number | null>(null);

  const press = (event: ReactPointerEvent, item: Task, start: number) => {
    const { target, button, isPrimary, pointerType, pointerId, clientY } = event;
    const scale = getScale();
    if (button !== 0 || !isPrimary || !scale) return;
    const pressed = (target as Element).closest('button');
    const isHandle = pressed?.matches('.handle');
    const isBody = pointerType === 'mouse' && (!pressed || pressed.matches('.block-name'));
    if (!isHandle && !isBody) return;
    const top = (timelineRef.current?.getBoundingClientRect().top ?? 0) + scale.y(start);
    setStart(null);
    setGesture({ item, start, pointerId, y: clientY, offset: clientY - top });
  };

  const isLocked = useEffectEvent(() => options.isLocked);
  const begin = useEffectEvent(() => options.onStart());
  const refuse = useEffectEvent(() => options.onRefuse());
  const end = useEffectEvent((item: Task, start: number | null) => {
    setStart(null);
    options.onEnd(item, start);
  });
  /** ポインターの高さにあたる始まり */
  const startAt = useEffectEvent(({ item, offset, start }: Gesture, y: number) => {
    const timeline = timelineRef.current;
    const scale = getScale();
    if (!timeline || !scale) return start;
    const time = scale.time(y - offset - timeline.getBoundingClientRect().top);
    return nearestStart(time, item.content.minutes, options.usable) ?? start;
  });
  /** 端に近ければ、スクロールする。端の近くで押して、反対へ引いたときは動かさない */
  const scrollNear = useEffectEvent((y: number, from: number) => {
    const view = options.getView();
    if (!view || view.bottom - view.top < EDGE * 2) return;
    if (y < view.top + EDGE && y < from) view.scroller.scrollTop -= SCROLL_STEP;
    else if (y > view.bottom - EDGE && y > from) view.scroller.scrollTop += SCROLL_STEP;
  });

  useEffect(() => {
    if (!gesture) return;
    const { item, pointerId } = gesture;
    /** waiting は引き始める前、over は、取り消したか断った後に、離すのを待っている */
    let phase: 'waiting' | 'dragging' | 'over' = 'waiting';
    let y = gesture.y;
    let frame = 0;
    const isOurs = (event: PointerEvent) => event.pointerId === pointerId;

    const follow = () => {
      scrollNear(y, gesture.y);
      setStart(startAt(gesture, y));
      frame = requestAnimationFrame(follow);
    };
    const finish = (start: number | null) => {
      if (phase !== 'dragging') return;
      phase = 'over';
      cancelAnimationFrame(frame);
      end(item, start === gesture.start ? null : start);
    };
    const move = (event: PointerEvent) => {
      if (!isOurs(event)) return;
      y = event.clientY;
      const distance = Math.abs(y - gesture.y);
      if (phase === 'waiting') {
        if (distance < (isLocked() ? REFUSE_DISTANCE : DRAG_DISTANCE)) return;
        if (isLocked()) {
          phase = 'over';
          refuse();
          return;
        }
        phase = 'dragging';
        begin();
        frame = requestAnimationFrame(follow);
      }
      if (phase === 'dragging') setStart(startAt(gesture, y));
    };
    const release = (event: PointerEvent) => {
      if (!isOurs(event)) return;
      if (phase !== 'waiting') swallowClick();
      finish(startAt(gesture, y));
      setGesture(null);
    };
    const cancel = (event: PointerEvent) => {
      if (!isOurs(event)) return;
      finish(null);
      setGesture(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || phase !== 'dragging') return;
      event.stopPropagation();
      finish(null);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
    return () => {
      // 引いている途中に、画面の幅が変わるなどして、時間割がなくなった
      finish(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape, true);
    };
  }, [gesture]);

  return {
    dragged: gesture && start !== null ? { itemId: gesture.item.id, start } : null,
    press,
  };
}
