/**
 * Adapted from Skiper UI "Theme toggle btn" (skiper26, free component), https://skiper-ui.com/v1/skiper26
 * Attribution: Skiper UI (shown in Settings › About).
 *
 * Kept: the View Transitions reveal (the "circle" variant: the new theme grows as a circle).
 * Changed for this app (UI_DESIGN_GUIDELINES §24):
 * - The circle grows from the control that was pressed, not a fixed corner.
 * - No next-themes: the caller passes a function that applies the mode (data-mode on <html>).
 * - No remote GIF variant (the app is offline) and no demo options panel.
 * - Duration and easing come from tokens.css (--dur-long, --ease-out), not 0.7s expo.
 * - Instant swap under prefers-reduced-motion or where View Transitions are unsupported.
 */

export interface RevealOrigin {
  x: number;
  y: number;
}

const STYLE_ID = 'theme-transition-styles';
// Let the clip-path animation below be the only motion; the default cross-fade is switched off.
const VIEW_TRANSITION_CSS = `
::view-transition-old(root),
::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
::view-transition-old(root) { z-index: 0; }
::view-transition-new(root) { z-index: 1; }
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = VIEW_TRANSITION_CSS;
  document.head.appendChild(style);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function readToken(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function parseMs(value: string): number {
  const n = Number.parseFloat(value);
  if (Number.isNaN(n)) return 420;
  return value.endsWith('ms') ? n : n * 1000;
}

export function supportsThemeReveal(): boolean {
  return typeof document.startViewTransition === 'function' && !prefersReducedMotion();
}

/**
 * Applies a theme change, revealing the new theme as a circle that grows from `origin`.
 * `apply` must update the DOM synchronously (set data-mode on <html>).
 */
export function revealThemeChange(apply: () => void, origin?: RevealOrigin): void {
  if (!supportsThemeReveal()) {
    apply();
    return;
  }
  ensureStyles();
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  const transition = document.startViewTransition(apply);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: parseMs(readToken('--dur-long', '420ms')),
          easing: readToken('--ease-out', 'ease-out'),
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => {
      // The transition was skipped (for example the page was hidden); the theme is already applied.
    });
}
