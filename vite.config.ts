import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/{unit,integration}/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/helpers/setup.ts'],
    // 並行で動くので、PC が忙しいと、1秒で終わるテストも5秒を超えることがある
    testTimeout: 20_000,
  },
});
