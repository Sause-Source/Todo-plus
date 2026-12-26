/**
 * 見えている範囲。スマホのキーボードは画面の高さ（dvh）を変えないので、
 * visualViewport で測る。
 */
export function getVisibleArea() {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  return {
    top,
    bottom: top + height,
    height,
    /** 画面の下から、キーボードなどに隠れている高さ */
    covered: Math.max(0, window.innerHeight - top - height),
  };
}

export function watchVisibleArea(onChange: () => void): () => void {
  const viewport = window.visualViewport;
  window.addEventListener('resize', onChange);
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  return () => {
    window.removeEventListener('resize', onChange);
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
}
