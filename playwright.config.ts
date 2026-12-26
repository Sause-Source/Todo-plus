import { defineConfig } from '@playwright/test';

const url = 'http://localhost:4173';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  // 並列が多いと、Chrome の起動や応答が止まり、関係のないテストが落ちる
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: url,
    // PC に入っている Chrome を使う。Playwright 専用のブラウザは導入しない。
    channel: 'chrome',
  },
  projects: [
    { name: 'pc', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
