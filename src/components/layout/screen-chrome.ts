import { createContext, useContext, useEffect, type ReactNode } from 'react';

/** One entry in a screen's ⋮ menu. */
export interface HeaderMenuItem {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

/** A screen's inner tabs, so a sideways swipe can move between them. */
export interface SwipeTabs {
  index: number;
  count: number;
  go: (index: number) => void;
}

/** What a screen shows in the header in place of its route's default title. */
export interface ScreenHeader {
  /** The real name of the thing on screen, for example the account's name. */
  title?: string | undefined;
  /** Actions under the ⋮ button (Edit, Archive…). */
  menu?: readonly HeaderMenuItem[] | undefined;
  /** One icon button before the bell, e.g. the tune icon for notification settings. */
  action?: { label: string; icon: ReactNode; onSelect: () => void } | undefined;
}

/**
 * Lets a screen tell the app shell what it needs around it.
 *
 * - A form screen docks its Save/Cancel bar at the bottom, so the shell hides the bottom
 *   navigation while the form is open (a form is a task: leave it with Cancel, Save or back).
 * - A detail screen names itself and puts Edit / Archive under a ⋮ menu in the header.
 */
export interface ScreenChrome {
  /** Registers a form action bar; returns the function that removes it. */
  dockActionBar: () => () => void;
  /** Sets the header for the current screen; returns the function that clears it. */
  setHeader: (header: ScreenHeader) => () => void;
  /** Lets a swipe move between the screen's inner tabs; returns the function that removes it. */
  registerSwipeTabs: (tabs: SwipeTabs) => () => void;
}

export const ScreenChromeContext = createContext<ScreenChrome>({
  dockActionBar: () => () => undefined,
  setHeader: () => () => undefined,
  registerSwipeTabs: () => () => undefined,
});

/** Hides the bottom navigation while the calling component is mounted. */
export function useDockedActionBar(): void {
  const { dockActionBar } = useContext(ScreenChromeContext);
  useEffect(() => dockActionBar(), [dockActionBar]);
}

/**
 * Names the screen in the header and gives it a ⋮ menu while mounted. Pass a stable `menu`
 * (useMemo) so the header does not update on every render.
 */
export function useScreenHeader(header: ScreenHeader): void {
  const { setHeader } = useContext(ScreenChromeContext);
  const { title, menu, action } = header;
  useEffect(() => setHeader({ title, menu, action }), [setHeader, title, menu, action]);
}

/**
 * Makes a screen's inner tabs swipeable (WhatsApp style): a swipe moves to the next or previous
 * inner tab, and past the last one the shell moves on to the next bottom tab.
 */
export function useSwipeTabs(index: number, count: number, go: (index: number) => void): void {
  const { registerSwipeTabs } = useContext(ScreenChromeContext);
  useEffect(() => registerSwipeTabs({ index, count, go }), [registerSwipeTabs, index, count, go]);
}
