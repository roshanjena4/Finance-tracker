import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 600;

function motionAllowed(): boolean {
  if (typeof window.matchMedia !== 'function' || typeof requestAnimationFrame !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Ease-out cubic: quick start, gentle landing on the exact value. */
function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * The value to draw while a figure animates to `target` (whole paise, so every frame is a real
 * amount and the last frame is exactly `target`).
 *
 * - Runs only once real data is shown: callers render it after loading, never from a placeholder.
 * - First appearance counts up from zero; a later change moves from the old figure to the new one.
 * - With reduced motion (or no animation support) it returns `target` straight away.
 * Screen readers are given the final value separately (AnimatedAmount), never the moving one.
 */
export function useCountUp(target: number): number {
  const animate = motionAllowed();
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);

  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  useEffect(() => {
    if (!animate) return;
    const from = shownRef.current;
    if (from === target) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      setShown(t >= 1 ? target : Math.round(from + (target - from) * easeOut(t)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target, animate]);

  return animate ? shown : target;
}
