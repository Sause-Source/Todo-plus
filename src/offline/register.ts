import { onWake } from '../ui/wake';

/**
 * 一度開いた後は、通信がなくても開けるようにする。
 * 使えない環境（プライベートブラウズなど）では、何もしない。
 */
export async function keepOffline(): Promise<void> {
  try {
    const scope = import.meta.env.BASE_URL;
    const registration = await navigator.serviceWorker.register(`${scope}sw.js`, {
      scope,
      updateViaCache: 'none',
    });
    // ホーム画面のアプリは、閉じずに何日も使われる。戻ってきたときに、新しい版を裏で用意する
    onWake(() => {
      if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
    });
  } catch {
    // 通信があれば、いつもどおり使える
  }
}
