import { useEffect, type RefObject } from 'react';

const MIN_DISTANCE = 64;
const MAX_DURATION_MS = 700;

/** Elements where a sideways drag means something else: inputs, charts, sliders, opt-outs. */
const IGNORE = 'input, textarea, select, [role="slider"], [data-no-swipe], .recharts-wrapper, dialog';

/** True when the touch started inside something that scrolls sideways itself. */
function insideHorizontalScroller(target: Element, root: Element): boolean {
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return false;
}

/**
 * Calls `onSwipe('next')` for a right-to-left swipe and `onSwipe('previous')` for left-to-right.
 * A swipe must be clearly sideways (twice as far across as down), long enough and quick, so
 * vertical scrolling never switches tabs; it is ignored on inputs, charts and anything that
 * scrolls sideways on its own.
 */
export function useSwipe(
  ref: RefObject<HTMLElement | null>,
  onSwipe: (direction: 'next' | 'previous') => void,
  enabled: boolean,
): void {
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    let start: { x: number; y: number; t: number } | null = null;

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target;
      if (event.touches.length !== 1 || !touch || !(target instanceof Element)) {
        start = null;
        return;
      }
      if (target.closest(IGNORE) || insideHorizontalScroller(target, root)) {
        start = null;
        return;
      }
      start = { x: touch.clientX, y: touch.clientY, t: event.timeStamp };
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const quick = event.timeStamp - start.t <= MAX_DURATION_MS;
      start = null;
      if (quick && Math.abs(dx) >= MIN_DISTANCE && Math.abs(dx) > 2 * Math.abs(dy)) {
        onSwipe(dx < 0 ? 'next' : 'previous');
      }
    };
    const onCancel = () => {
      start = null;
    };
    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchend', onEnd, { passive: true });
    root.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, onSwipe, enabled]);
}
