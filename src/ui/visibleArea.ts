/** 端末の時計の帯、ホームバー、横向きの切り欠きに隠れる幅。値は CSS（tokens.css）から読む */
function getSafeArea() {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return {
    top: read('--safe-top'),
    bottom: read('--safe-bottom'),
    left: read('--safe-left'),
    right: read('--safe-right'),
  };
}

/**
 * 部品を置いてよい、見えている範囲。スマホのキーボードは画面の高さ（dvh）を変えないので、
 * visualViewport で測る。
 */
export function getVisibleArea() {
  const viewport = window.visualViewport;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewBottom = viewTop + (viewport?.height ?? window.innerHeight);
  const safe = getSafeArea();
  const top = Math.max(viewTop, safe.top);
  const bottom = Math.min(viewBottom, window.innerHeight - safe.bottom);
  return {
    top,
    bottom,
    height: bottom - top,
    left: safe.left,
    right: window.innerWidth - safe.right,
    /** 画面の下から、キーボードなどに隠れている高さ */
    covered: Math.max(0, window.innerHeight - viewBottom),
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
