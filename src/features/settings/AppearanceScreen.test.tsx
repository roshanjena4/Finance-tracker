import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { THEME_STORAGE_KEY } from '@/services/theme-mode';
import { makeStore } from '@/store/store';
import { AppearanceScreen } from './AppearanceScreen';

describe('AppearanceScreen', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.mode;
  });

  it('switches to dark, remembers it, and can return to following the system', async () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <AppearanceScreen />
      </Provider>,
    );
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.mode).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(store.getState().preferences.themeMode).toBe('dark');
    expect(screen.getByText('Always dark, whatever your phone uses.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(document.documentElement.dataset.mode).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('moves the choice with arrow keys', async () => {
    render(
      <Provider store={makeStore()}>
        <AppearanceScreen />
      </Provider>,
    );
    screen.getByRole('radio', { name: 'System' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  });
});
