import { isThemeMode, type ThemeMode } from '@/store/preferences-slice';

/**
 * The colour mode is the only preference read before the app unlocks, so it is mirrored in
 * localStorage (it is not financial or personal data). From Phase 2 the authoritative copy also
 * lives in the encrypted app settings; this mirror only prevents a flash of the wrong theme.
 * index.html reads the same key before first paint.
 */
export const THEME_STORAGE_KEY = 'pfm-mode';

export function readStoredThemeMode(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function storeThemeMode(mode: ThemeMode): void {
  try {
    if (mode === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Storage can be unavailable; the mode still applies for this session.
  }
}

export function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return mode;
}

/** Sets or clears data-mode on <html>; tokens.css does the rest. */
export function applyThemeMode(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'system') delete root.dataset.mode;
  else root.dataset.mode = mode;
}
