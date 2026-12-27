import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const svg = readFileSync('ai-docs/design/app-icon.svg');

// PNG は、このテストで元の絵から作ったもの。元の絵を変えたら、`--update-snapshots` で作り直す
for (const [file, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
] as const) {
  test(`R10: ${file} は、元の絵を${size}pxで描いたものと同じ`, async ({ page, isMobile }) => {
    test.skip(isMobile, '画面の幅によらない');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>body { margin: 0 } img { display: block; width: 100% }</style>
       <img src="data:image/svg+xml;base64,${svg.toString('base64')}" />`,
    );
    await page.locator('img').evaluate((image) => (image as HTMLImageElement).decode());
    expect(await page.screenshot()).toMatchSnapshot(file, { maxDiffPixelRatio: 0.002 });
  });
}

test('R10: アイコンを丸く切り抜かれても、図が欠けない', async ({ page, isMobile }) => {
  test.skip(isMobile, '画面の幅によらない');
  const png = readFileSync('public/icon-512.png').toString('base64');
  // 端末が切り抜くのは、いちばん小さくて、直径80%の円
  const farthest = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = new OffscreenCanvas(512, 512);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas が使えない');
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, 512, 512);
    let farthest = 0;
    for (let i = 0; i < 512 * 512; i++) {
      // 背景は #37352F。図は白
      if ((data[i * 4] ?? 0) > 0x50)
        farthest = Math.max(farthest, Math.hypot((i % 512) - 255.5, Math.floor(i / 512) - 255.5));
    }
    return farthest;
  }, png);
  expect(farthest).toBeGreaterThan(100);
  expect(farthest).toBeLessThanOrEqual(512 * 0.4);
});
