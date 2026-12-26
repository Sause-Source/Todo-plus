import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom にない機能。画面の幅は 1024px（PC）、マウスのある端末として答える
window.matchMedia = (query) =>
  ({
    matches: !query.includes('max-width: 899px'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  cleanup();
});
