import '@fontsource/wix-madefor-display/500.css';
import '@fontsource/wix-madefor-text/400.css';
import '@fontsource/wix-madefor-text/500.css';
import '@fontsource/wix-madefor-text/600.css';
import './styles/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { BootError } from './app/BootError';
import { describeError, showErrorDetails } from './app/error-details';
import { UnsupportedPlatformError, createPlatform } from './infrastructure/platform/create-platform';
import { MigrationError } from './infrastructure/database/migrator';
import { SecurityService } from './services/security-service';
import { applyThemeMode, readStoredThemeMode } from './services/theme-mode';
import { makeStore } from './store/store';

const themeMode = readStoredThemeMode();
applyThemeMode(themeMode);
const store = makeStore({ preferences: { themeMode } });

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root is missing from index.html.');
const root = createRoot(container);

async function boot(): Promise<void> {
  try {
    const security = new SecurityService(await createPlatform());
    const initialStatus = await security.status();
    root.render(
      <StrictMode>
        <App store={store} security={security} initialStatus={initialStatus} />
      </StrictMode>,
    );
  } catch (error) {
    // Only known, non-sensitive messages are shown; details never reach the screen or the logs.
    const message =
      error instanceof UnsupportedPlatformError || error instanceof MigrationError
        ? error.message
        : 'Secure storage could not be opened on this phone.';
    root.render(
      <BootError message={message} details={showErrorDetails ? describeError(error) : undefined} />,
    );
  }
}

void boot();
