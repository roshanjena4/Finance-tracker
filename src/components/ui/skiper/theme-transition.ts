/**
 * Adapted from Skiper UI "Theme toggle btn" (skiper26, free component), https://skiper-ui.com/v1/skiper26
 * Attribution: Skiper UI (shown in Settings › About).
 *
 * Kept: the View Transitions reveal, now the "polygon" variant from the top-right with blur
 * (owner's choice, December 2026: <ThemeToggleButton variant="polygon" start="top-right" blur />):
 * the published clip-path polygons and the 8px → 4px → 0 blur, 0.7 s.
 * Changed for this app (UI_DESIGN_GUIDELINES §24):
 * - No next-themes: the caller passes a function that applies the mode (data-mode on <html>).
 * - No remote GIF variant (the app is offline) and no demo options panel.
 * - Easing from tokens.css (--ease-out) instead of the demo's --expo-out variable.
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

export function supportsThemeReveal(): boolean {
  return typeof document.startViewTransition === 'function' && !prefersReducedMotion();
}

/** skiper26's polygon clip paths for start="top-right": one sweep into dark, the mirror into light. */
const POLYGON_TOP_RIGHT = {
  dark: {
    from: 'polygon(150% -71%, 250% 71%, 250% 71%, 150% -71%)',
    to: 'polygon(150% -71%, 250% 71%, 50% 171%, -71% 50%)',
  },
  light: {
    from: 'polygon(-71% 50%, 50% 171%, 50% 171%, -71% 50%)',
    to: 'polygon(-71% 50%, 50% 171%, 250% 71%, 150% -71%)',
  },
} as const;
const DURATION_MS = 700;

/**
 * Applies a theme change, revealing the new theme as a polygon sweeping in from the top-right
 * corner, sharpening from a blur as it goes. `apply` must update the DOM synchronously (set
 * data-mode on <html>). `toDark` picks the sweep. This variant always starts at the top-right.
 */
export function revealThemeChange(apply: () => void, toDark = false): void {
  if (!supportsThemeReveal()) {
    apply();
    return;
  }
  ensureStyles();
  const path = toDark ? POLYGON_TOP_RIGHT.dark : POLYGON_TOP_RIGHT.light;
  const transition = document.startViewTransition(apply);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        [
          { clipPath: path.from, filter: 'blur(8px)' },
          { filter: 'blur(4px)', offset: 0.5 },
          { clipPath: path.to, filter: 'blur(0px)' },
        ],
        {
          duration: DURATION_MS,
          easing: readToken('--ease-out', 'ease-out'),
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => {
      // The transition was skipped (for example the page was hidden); the theme is already applied.
    });
}
