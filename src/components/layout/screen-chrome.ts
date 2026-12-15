import { createContext, useContext, useEffect } from 'react';

/**
 * Lets a screen tell the app shell what it docks at the bottom of the screen.
 *
 * A form screen docks its Save/Cancel bar there, so the shell hides the bottom navigation while
 * the form is open (a form is a task: leave it with Cancel, Save or back). One shared mechanism
 * keeps every form's actions clear of the navigation bar and the Android gesture area.
 */
export interface ScreenChrome {
  /** Registers a form action bar; returns the function that removes it. */
  dockActionBar: () => () => void;
}

export const ScreenChromeContext = createContext<ScreenChrome>({
  dockActionBar: () => () => undefined,
});

/** Hides the bottom navigation while the calling component is mounted. */
export function useDockedActionBar(): void {
  const { dockActionBar } = useContext(ScreenChromeContext);
  useEffect(() => dockActionBar(), [dockActionBar]);
}
