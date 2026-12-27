import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { build } from 'vite';

/** 公開先と同じ置き場所 */
export const BASE = '/PersonalizedTodo/';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

export const filesIn = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => statSync(join(dir, file)).isFile())
    .map((file) => file.replaceAll('\\', '/'));

/** 製品と同じ設定でビルドする。版が分かるように、画面の名前と CSS に `mark` を書き足す */
export async function buildVersion(outDir: string, mark: string) {
  const marked: string[] = [];
  await build({
    logLevel: 'error',
    build: { outDir, emptyOutDir: true },
    plugins: [
      {
        name: 'mark-version',
        enforce: 'pre',
        transform(code, id) {
          if (id.endsWith('/src/App.tsx')) {
            marked.push(id);
            return code.replace('<h1>Todo+</h1>', `<h1>Todo+ ${mark}</h1>`);
          }
          if (id.endsWith('/src/styles/tokens.css')) {
            marked.push(id);
            return `${code}\n:root { --version: '${mark}'; }`;
          }
          return undefined;
        },
      },
    ],
  });
  if (marked.length !== 2) throw new Error(`版の印を付けられない: ${marked.join()}`);
}

export interface Site {
  url: string;
  /** 配っているフォルダ。差し替えると、新しい版を公開したのと同じになる */
  dir: string;
  isDown: boolean;
  /** 1つのファイルだけ、別の中身（null なら 404）で答える */
  overrides: Map<string, Buffer | null>;
  /** 答えた記録 */
  log: { path: string; status: number }[];
  close: () => Promise<void>;
}

/** GitHub Pages と同じように配る。前の版のファイルは残らず、10分のキャッシュが付く */
export async function serve(dir: string): Promise<Site> {
  const server = createServer((request, response) => {
    if (site.isDown) {
      request.socket.destroy();
      return;
    }
    const path = request.url ?? '';
    const file = path.startsWith(BASE) ? path.slice(BASE.length) || 'index.html' : null;
    let body: Buffer | null = null;
    if (file !== null) {
      const override = site.overrides.get(file);
      if (override !== undefined) body = override;
      else if (filesIn(site.dir).includes(file)) body = readFileSync(join(site.dir, file));
    }
    const status = body ? 200 : 404;
    site.log.push({ path, status });
    response.writeHead(status, {
      'content-type': TYPES[extname(file ?? '')] ?? 'text/html',
      'cache-control': 'max-age=600',
    });
    response.end(body ?? 'Not Found');
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  const site: Site = {
    url: `http://localhost:${(server.address() as AddressInfo).port}${BASE}`,
    dir,
    isDown: false,
    overrides: new Map(),
    log: [],
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
  return site;
}
