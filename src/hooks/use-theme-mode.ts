import { useCallback, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { revealThemeChange, type RevealOrigin } from '@/components/ui/skiper/theme-transition';
import { applyThemeMode, resolveThemeMode, storeThemeMode, systemPrefersDark } from '@/services/theme-mode';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { themeModeChanged, type ThemeMode } from '@/store/preferences-slice';

function subscribeToSystemScheme(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

/** The current mode, the light/dark it resolves to, and a setter that reveals the change. */
export function useThemeMode() {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((state) => state.preferences.themeMode);
  const systemDark = useSyncExternalStore(subscribeToSystemScheme, systemPrefersDark, () => false);
  const resolved: 'light' | 'dark' = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  const setMode = useCallback(
    (next: ThemeMode, origin?: RevealOrigin) => {
      if (next === mode) return;
      storeThemeMode(next);
      const willChangeColours = resolveThemeMode(next) !== resolveThemeMode(mode);
      const apply = () => {
        flushSync(() => {
          dispatch(themeModeChanged(next));
        });
        applyThemeMode(next);
      };
      if (willChangeColours) revealThemeChange(apply, origin);
      else apply();
    },
    [dispatch, mode],
  );

  return { mode, resolved, setMode };
}
