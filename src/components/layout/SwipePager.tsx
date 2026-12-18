import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/** Where a sideways drag means something else: inputs, charts, sliders, opt-outs. */
const IGNORE = 'input, textarea, select, [role="slider"], [data-no-swipe], .recharts-wrapper';
const COMPLETE_FRACTION = 0.25;
const FLICK_SPEED = 0.5; // px per ms

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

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
 * Inner tabs that follow the finger (WhatsApp style). The current panel and its neighbours sit side
 * by side; dragging sideways moves them with the finger, so the next panel slides in from the right
 * (or the previous one from the left). Past a quarter of the width, or with a quick flick, it moves
 * to that tab; otherwise it springs back. Vertical scrolling stays with the browser (touch-action
 * pan-y), and drags that start on inputs, charts or sideways scrollers are left alone. Tapping a tab
 * animates the same way. Under reduced motion the change is instant.
 *
 * Only the current panel and its two neighbours are rendered; the neighbours are clipped to the
 * current panel's height so a taller neighbour never lengthens the page.
 */
export function SwipePager({
  index,
  count,
  onIndexChange,
  render,
  label,
}: {
  index: number;
  count: number;
  onIndexChange: (index: number) => void;
  render: (index: number) => ReactNode;
  /** Names the region for assistive technology, e.g. "Wealth section". */
  label: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const gesture = useRef<{ x: number; y: number; t: number; horizontal: boolean | null } | null>(null);

  // Clip neighbours to the current panel's height.
  useLayoutEffect(() => {
    const el = activeRef.current;
    if (!el) return;
    const measure = () => {
      setHeight(el.offsetHeight);
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => {
      observer?.disconnect();
    };
  }, [index]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const width = () => root.clientWidth || 1;

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target;
      if (event.touches.length !== 1 || !touch || !(target instanceof Element)) return;
      if (target.closest(IGNORE) || insideHorizontalScroller(target, root)) return;
      gesture.current = { x: touch.clientX, y: touch.clientY, t: event.timeStamp, horizontal: null };
    };
    const onMove = (event: TouchEvent) => {
      const g = gesture.current;
      const touch = event.touches[0];
      if (!g || !touch) return;
      const dx = touch.clientX - g.x;
      const dy = touch.clientY - g.y;
      if (g.horizontal === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        g.horizontal = Math.abs(dx) > Math.abs(dy);
      }
      if (!g.horizontal) return;
      // Resist past the first and last tab.
      const atEdge = (dx > 0 && index === 0) || (dx < 0 && index === count - 1);
      setDrag(atEdge ? dx / 4 : dx);
    };
    const onEnd = (event: TouchEvent) => {
      const g = gesture.current;
      gesture.current = null;
      const touch = event.changedTouches[0];
      if (!g?.horizontal || !touch) {
        setDrag(null);
        return;
      }
      const dx = touch.clientX - g.x;
      const speed = Math.abs(dx) / Math.max(1, event.timeStamp - g.t);
      const far = Math.abs(dx) > width() * COMPLETE_FRACTION || speed > FLICK_SPEED;
      const next = dx < 0 ? index + 1 : index - 1;
      setDrag(null);
      if (far && next >= 0 && next < count) onIndexChange(next);
    };
    const onCancel = () => {
      gesture.current = null;
      setDrag(null);
    };
    root.addEventListener('touchstart', onStart, { passive: true });
    root.addEventListener('touchmove', onMove, { passive: true });
    root.addEventListener('touchend', onEnd, { passive: true });
    root.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      root.removeEventListener('touchstart', onStart);
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onCancel);
    };
  }, [index, count, onIndexChange]);

  const animate = drag === null && !prefersReducedMotion();
  return (
    <div ref={rootRef} role="region" aria-label={label} className="touch-pan-y overflow-hidden">
      <div
        className={cn(
          'flex items-start',
          animate && 'transition-transform duration-[var(--dur-short)] ease-[var(--ease-out)]',
        )}
        style={{ transform: `translateX(calc(${String(-index * 100)}% + ${String(drag ?? 0)}px))` }}
      >
        {Array.from({ length: count }, (_, i) => {
          const near = Math.abs(i - index) <= 1;
          const active = i === index;
          return (
            <div
              key={i}
              ref={active ? activeRef : undefined}
              aria-hidden={active ? undefined : true}
              inert={active ? undefined : true}
              className="w-full min-w-0 shrink-0"
              style={active || height === null ? undefined : { maxHeight: height, overflow: 'hidden' }}
            >
              {near ? render(i) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
