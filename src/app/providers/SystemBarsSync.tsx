import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useEffect } from 'react';
import { useThemeMode } from '@/hooks/use-theme-mode';
import { matchWindowToPage } from '@/infrastructure/platform/app-window';

/**
 * Keeps the Android status and navigation bars at one with the app in the current mode: icons
 * readable (Capacitor's SystemBars) and the window behind the bars painted in the page colour, so
 * there is no band between the status bar and the header. Does nothing in a browser.
 */
export function SystemBarsSync() {
  const { resolved } = useThemeMode();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // SystemBarsStyle.Dark means light icons, for a dark background.
    const style = resolved === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    void SystemBars.setStyle({ style }).catch(() => undefined);
    // After the new mode's colours apply (the theme switch may run a view transition first).
    const frame = requestAnimationFrame(() => {
      void matchWindowToPage();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [resolved]);
  return null;
}
