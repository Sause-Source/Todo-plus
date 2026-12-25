import { expect, test } from '@playwright/test';

// 環境が動くことだけを確かめる。最初の本物のテストができたら消す。
test('環境確認: ビルドした画面をブラウザで開ける', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TODO');
});
