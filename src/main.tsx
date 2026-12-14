import '@fontsource/wix-madefor-display/500.css';
import '@fontsource/wix-madefor-text/400.css';
import '@fontsource/wix-madefor-text/500.css';
import '@fontsource/wix-madefor-text/600.css';
import './styles/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { applyThemeMode, readStoredThemeMode } from './services/theme-mode';
import { makeStore } from './store/store';

const themeMode = readStoredThemeMode();
applyThemeMode(themeMode);
const store = makeStore({ preferences: { themeMode } });

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root is missing from index.html.');

createRoot(container).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);
