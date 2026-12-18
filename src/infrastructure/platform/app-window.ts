import { Capacitor, registerPlugin } from '@capacitor/core';

/** The app's own Android plugin (android/.../AppWindowPlugin.java). */
interface AppWindowPlugin {
  setBackgroundColor(options: { color: string }): Promise<void>;
}
const AppWindow = registerPlugin<AppWindowPlugin>('AppWindow');

/** Any CSS colour (the theme uses OKLCH) as #RRGGBB, which Android can parse. */
export function toHexColor(css: string): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Paints the Android window behind the page in the page's own background colour, so the strips
 * Capacitor keeps clear for the status and navigation bars (on older WebViews) match the header.
 * Does nothing in a browser.
 */
export async function matchWindowToPage(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const color = toHexColor(getComputedStyle(document.body).backgroundColor);
  if (color) await AppWindow.setBackgroundColor({ color }).catch(() => undefined);
}
