import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { THEME_STORAGE_KEY } from '@/services/theme-mode';
import { makeStore } from '@/store/store';
import { SettingsScreen } from './SettingsScreen';

describe('theme switch on the Settings list', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.mode;
  });

  it('switches to dark, remembers it, and can return to following the system', async () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SettingsScreen />
        </MemoryRouter>
      </Provider>,
    );
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.mode).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(store.getState().preferences.themeMode).toBe('dark');
    expect(screen.getByText('Always dark.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(document.documentElement.dataset.mode).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('moves the choice with arrow keys', async () => {
    render(
      <Provider store={makeStore()}>
        <MemoryRouter>
          <SettingsScreen />
        </MemoryRouter>
      </Provider>,
    );
    screen.getByRole('radio', { name: 'System' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  });
});
