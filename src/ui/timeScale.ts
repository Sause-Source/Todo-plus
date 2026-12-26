import type { Span } from '../todo/schedule';

const PX_PER_MINUTE = 1.1;

export interface TimeScale {
  height: number;
  /** 時刻の、上からの位置 */
  y: (time: number) => number;
  /** 上からの位置にあたる時刻 */
  time: (y: number) => number;
}

/** 時間割の縦の軸。短い項目が `minHeight` に足りるように、その時間だけを伸ばす */
export function createTimeScale(
  from: number,
  to: number,
  boxes: (Span & { minHeight: number })[],
): TimeScale {
  const edges = new Set([from, to, ...boxes.flatMap((box) => [box.start, box.end])]);
  const times = [...edges].filter((time) => time >= from && time <= to).sort((a, b) => a - b);
  const parts = times.slice(1).map((end, i) => {
    const start = times[i] ?? from;
    return { start, end, top: 0, height: (end - start) * PX_PER_MINUTE };
  });
  for (const box of [...boxes].sort((a, b) => a.end - a.start - (b.end - b.start))) {
    const inside = parts.filter((part) => part.start >= box.start && part.end <= box.end);
    const height = inside.reduce((sum, part) => sum + part.height, 0);
    if (height >= box.minHeight) continue;
    for (const part of inside) part.height *= box.minHeight / height;
  }
  let height = 0;
  for (const part of parts) {
    part.top = height;
    height += part.height;
  }

  const last = parts.at(-1);
  return {
    height,
    y(time) {
      const part = parts.find(({ end }) => time <= end) ?? last;
      if (!part) return 0;
      return part.top + ((time - part.start) / (part.end - part.start)) * part.height;
    },
    time(y) {
      const part = parts.find(({ top, height }) => y <= top + height) ?? last;
      if (!part) return from;
      return part.start + ((y - part.top) / part.height) * (part.end - part.start);
    },
  };
}
