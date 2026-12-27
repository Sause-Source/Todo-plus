import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Service Worker に、公開する全ファイルの名前と、中身を確かめる値を書き込む。
 * 中身が同じなら版も同じになり、文書だけを直したときに、端末が読み直さない。
 */
function listFilesForOffline(): Plugin {
  return {
    name: 'list-files-for-offline',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir) throw new Error('出力先のフォルダが分からない');
      const worker = join(dir, 'sw.js');
      const code = readFileSync(worker, 'utf8');
      const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((file) => file !== 'sw.js' && statSync(join(dir, file)).isFile())
        .map((file) => {
          const hash = createHash('sha256').update(readFileSync(join(dir, file)));
          return [file.replaceAll('\\', '/'), `sha256-${hash.digest('base64')}`];
        });
      const list = JSON.stringify(files);
      const version = createHash('sha256').update(code).update(list).digest('hex').slice(0, 12);
      const filled = code
        .replace('__VERSION__', () => JSON.stringify(version))
        .replace('__FILES__', () => list);
      if (/__(VERSION|FILES)__/.test(filled) || !filled.includes(list))
        throw new Error('sw.js に、ファイルの一覧を書き込めない');
      writeFileSync(worker, filled);
    },
  };
}

export default defineConfig({
  // GitHub Pages では、リポジトリの名前の下に置かれる
  base: '/PersonalizedTodo/',
  plugins: [react(), listFilesForOffline()],
  build: {
    rolldownOptions: {
      input: ['index.html', 'src/offline/sw.ts'],
      output: {
        // 置き場所と名前が変わると、前の版の Service Worker が更新されなくなる
        entryFileNames: ({ name }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/helpers/setup.ts'],
    // 並行で動くので、PC が忙しいと、1秒で終わるテストも5秒を超えることがある
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'main',
          include: ['tests/{unit,integration}/**/*.test.{ts,tsx}'],
          exclude: ['**/*.speed.test.ts'],
        },
      },
      {
        // 速さを測るテスト。同時に動くテストの分だけ遅くならないように、最後に単独で動かす
        extends: true,
        test: {
          name: 'speed',
          include: ['tests/unit/**/*.speed.test.ts'],
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
