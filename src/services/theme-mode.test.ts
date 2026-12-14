import {
  THEME_STORAGE_KEY,
  applyThemeMode,
  readStoredThemeMode,
  resolveThemeMode,
  storeThemeMode,
} from './theme-mode';

describe('theme mode service', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.mode;
  });

  it('stores light and dark, and clears the key for system', () => {
    storeThemeMode('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(readStoredThemeMode()).toBe('dark');
    storeThemeMode('system');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(readStoredThemeMode()).toBe('system');
  });

  it('ignores unknown stored values', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'neon');
    expect(readStoredThemeMode()).toBe('system');
  });

  it('sets data-mode for explicit modes and removes it for system', () => {
    applyThemeMode('light');
    expect(document.documentElement.dataset.mode).toBe('light');
    applyThemeMode('system');
    expect(document.documentElement.dataset.mode).toBeUndefined();
  });

  it('resolves system from the OS preference (light in tests)', () => {
    expect(resolveThemeMode('system')).toBe('light');
    expect(resolveThemeMode('dark')).toBe('dark');
  });
});
