import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createStore } from './storage/store';
import './styles/tokens.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('#root が index.html にありません');
}

const store = createStore(() => window.localStorage);

createRoot(root).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
