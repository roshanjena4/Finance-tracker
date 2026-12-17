import { useCallback, useSyncExternalStore } from 'react';

/**
 * Whether the dashboard hides its net worth figures (the eye toggle). Only this on/off choice is
 * stored on the phone, never an amount, so it is kept outside the encrypted database and survives
 * restarts (owner's decision, December 2026: remember it until the eye is tapped again).
 */
const KEY = 'pfm.hideNetWorth';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHiddenAmounts(): [boolean, () => void] {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  const toggle = useCallback(() => {
    try {
      if (read()) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, '1');
    } catch {
      // Storage unavailable: the choice lasts only until the app restarts.
    }
    for (const l of listeners) l();
  }, []);
  return [hidden, toggle];
}
