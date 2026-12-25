import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../../src/App';

// 環境が動くことだけを確かめる。最初の本物のテストができたら消す。
test('環境確認: 画面の部品を描画できる', () => {
  render(<App />);

  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('TODO');
});
