/**
 * 通信がなくても開けるようにする Service Worker。
 *
 * 1つの版のファイルを、1つのキャッシュにまとめて置く。すべてそろった版だけを使い、版を混ぜない。
 * 新しい版は裏で用意し、次に開いた画面から使う。開いている画面は、読み込み直さない。
 */

declare const self: ServiceWorkerGlobalScope;
/** ビルドのときに書き込まれる（vite.config.ts） */
declare const __VERSION__: string;
declare const __FILES__: [file: string, integrity: string][];

// キャッシュは、同じ持ち主のほかのサイトと共有される。この名前で始まるものだけに触る
const PREFIX = 'todo-plus:';
const CACHE = PREFIX + __VERSION__;
const { scope } = self.registration;
const PAGE = new URL('index.html', scope).href;

// 自分で確かめて置いたファイルなので、要求の細かい違いは見ない
const find = (cacheName: string, url: string) => caches.match(url, { cacheName, ignoreVary: true });

/** この版のファイルを、すべて置く。1つでも届かないか、中身が違えば失敗する */
async function download() {
  // 途中で失敗したときの残りを消す。前の版に戻したときも、一番新しい版として並べ直す
  await caches.delete(CACHE);
  const cache = await caches.open(CACHE);
  await Promise.all(
    __FILES__.map(async ([file, integrity]) => {
      const url = new URL(file, scope).href;
      await cache.put(url, await fetch(url, { cache: 'no-cache', integrity }));
    }),
  );
}

const ownCaches = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

/** 前の版を片付ける。前の版で開いている画面があるかもしれない間は、残す */
async function cleanUp(openingId: string) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.some(({ id, url }) => id !== openingId && url.startsWith(scope))) return;
  // 自分より後にできたものは、用意している途中の新しい版
  const names = await ownCaches();
  for (const name of names.slice(0, Math.max(0, names.indexOf(CACHE)))) await caches.delete(name);
}

async function openPage(request: Request) {
  return (await find(CACHE, PAGE)) ?? fetch(request);
}

/** ファイル名に中身の印が付いているので、前の版の画面には、前の版のファイルが見つかる */
async function readFile(request: Request) {
  const older = (await ownCaches()).filter((name) => name !== CACHE).reverse();
  for (const name of [CACHE, ...older]) {
    const found = await find(name, request.url);
    if (found) return found;
  }
  return fetch(request);
}

self.addEventListener('install', (event) => {
  // 前の版の画面が残っていても、次に開く画面から、この版を使う
  event.waitUntil(download().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // 初めて開いた画面も受け持つ。新しい版が公開された後も、その画面のファイルを読めるようにする
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname, href } = new URL(request.url);
  if (request.method !== 'GET' || !href.startsWith(scope)) return;
  if (request.mode !== 'navigate') {
    event.respondWith(readFile(request));
    return;
  }
  if (origin + pathname !== scope && origin + pathname !== PAGE) return;
  event.respondWith(openPage(request));
  event.waitUntil(
    find(CACHE, PAGE).then((page) =>
      // ほかのサイトやブラウザに消されていたら、置き直す
      page ? cleanUp(event.resultingClientId) : download().catch(() => undefined),
    ),
  );
});
