import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { App } from '../../src/App';
import { createStore } from '../../src/storage/store';
import { FakeStorage } from './fakeStorage';

/** 端末の保存先を1つ用意して、アプリを開く。同じ storage を渡すと、開き直しや別のタブになる */
export function renderApp(storage = new FakeStorage()) {
  const store = createStore(() => storage);
  return { user: userEvent.setup(), storage, ...render(<App store={store} />) };
}

/** 別のタブが保存したときに、ブラウザが送る知らせ */
export function notifyOtherTabSaved() {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage'));
  });
}
