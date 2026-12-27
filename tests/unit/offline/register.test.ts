import { afterEach, expect, test, vi } from 'vitest';
import { keepOffline } from '../../../src/offline/register';

const useServiceWorker = (value: unknown) =>
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value });

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

test('R10: 自分の置き場所だけを受け持つ Service Worker を登録する', async () => {
  const register = vi.fn().mockResolvedValue({ update: vi.fn().mockResolvedValue(undefined) });
  useServiceWorker({ register });
  await keepOffline();
  // sw.js は、ブラウザに残っている古いものを使わず、いつも公開先に確かめる
  // 置き場所は、テストでは `/`。公開先での値は、e2e（home-screen.spec.ts）で確かめる
  const base = import.meta.env.BASE_URL;
  expect(register).toHaveBeenCalledExactlyOnceWith(`${base}sw.js`, {
    scope: base,
    updateViaCache: 'none',
  });
});

test('R10: 戻ってきたときに新しい版を確かめ、通信がなくても例外にしない', async () => {
  const update = vi.fn().mockRejectedValue(new TypeError('通信できない'));
  useServiceWorker({ register: vi.fn().mockResolvedValue({ update }) });
  await keepOffline();
  expect(update).not.toHaveBeenCalled();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(update).toHaveBeenCalledTimes(1);
});

test('R10: Service Worker がない、登録を断られる環境でも、例外にしない', async () => {
  await expect(keepOffline()).resolves.toBeUndefined();
  useServiceWorker({ register: vi.fn().mockRejectedValue(new DOMException('', 'SecurityError')) });
  await expect(keepOffline()).resolves.toBeUndefined();
});
