import { useEffect, useState } from 'react';

const PAUSE_MS = 600;

/**
 * 間違いが、手を止めても残っているか。「14:00」と打つ途中の「01:00」で、理由を出さないようにする。
 * `mistake` は間違いの中身。null なら、間違いはない
 */
export function usePaused(mistake: string | null): boolean {
  const [paused, setPaused] = useState<string | null>(null);
  useEffect(() => {
    if (mistake === null) return;
    const timer = window.setTimeout(() => setPaused(mistake), PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      setPaused(null);
    };
  }, [mistake]);
  return mistake !== null && paused === mistake;
}
