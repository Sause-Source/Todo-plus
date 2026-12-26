/** 別のアプリやタブから戻ったとき、通信が戻ったときに呼ぶ */
export function onWake(callback: () => void): () => void {
  const targets: [EventTarget, string][] = [
    [document, 'visibilitychange'],
    [window, 'focus'],
    [window, 'pageshow'],
    [window, 'online'],
  ];
  for (const [target, type] of targets) target.addEventListener(type, callback);
  return () => {
    for (const [target, type] of targets) target.removeEventListener(type, callback);
  };
}
