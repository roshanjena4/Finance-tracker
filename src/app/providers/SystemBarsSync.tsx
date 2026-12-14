import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useEffect } from 'react';
import { useThemeMode } from '@/hooks/use-theme-mode';

/**
 * Keeps the Android status and navigation bar icons readable in the current mode.
 * Uses Capacitor's built-in SystemBars API. Does nothing in a browser.
 */
export function SystemBarsSync() {
  const { resolved } = useThemeMode();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // SystemBarsStyle.Dark means light icons, for a dark background.
    const style = resolved === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    void SystemBars.setStyle({ style }).catch(() => undefined);
  }, [resolved]);
  return null;
}
