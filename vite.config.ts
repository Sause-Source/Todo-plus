import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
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
