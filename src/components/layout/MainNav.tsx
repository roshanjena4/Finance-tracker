import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { TABS, tabForPath } from '@/constants/navigation';
import { cn } from '@/utils/cn';

interface IndicatorBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The five destinations: a bottom bar under 600dp, a rail from 600dp (UI_DESIGN_GUIDELINES §19).
 * Re-tapping the current tab scrolls to top, then returns to the tab's root.
 *
 * Motion (WhatsApp-like): one selection pill sits behind the icons and slides to the new tab with a
 * transform transition; the new icon zooms in slightly and the old one settles back. Icons stay on
 * screen throughout. Under reduced motion the pill jumps and nothing scales.
 */
export function MainNav({ variant }: { variant: 'bar' | 'rail' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentTab = tabForPath(location.pathname);
  const navRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<IndicatorBox | null>(null);

  // Measure the active tab's icon slot, so the pill lands exactly behind it at any size.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const slot = nav.querySelector<HTMLElement>('[aria-current="page"] [data-icon-slot]');
      if (!slot) {
        setBox(null);
        return;
      }
      const navRect = nav.getBoundingClientRect();
      const r = slot.getBoundingClientRect();
      setBox({ x: r.left - navRect.left, y: r.top - navRect.top, width: r.width, height: r.height });
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(nav);
    return () => {
      observer?.disconnect();
    };
  }, [currentTab]);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className={cn(
        variant === 'bar'
          ? 'glass pb-safe fixed inset-x-0 bottom-0 z-[var(--z-nav)] grid h-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px))] grid-cols-5 wide:hidden'
          : 'pt-safe pl-safe fixed inset-y-0 left-0 z-[var(--z-nav)] hidden w-[var(--rail-w)] content-start gap-2 bg-paper-2 py-4 wide:grid',
      )}
    >
      {box ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 rounded-pill bg-accent-tint transition-transform duration-[var(--dur-long)] ease-[var(--ease-out)]"
          style={{
            width: box.width,
            height: box.height,
            transform: `translate(${String(box.x)}px, ${String(box.y)}px)`,
          }}
        />
      ) : null}
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = currentTab === tab.path;
        return (
          <NavLink
            key={tab.path}
            to={tab.path}
            end={tab.path === '/'}
            aria-current={active ? 'page' : undefined}
            onClick={(event) => {
              if (!active) return;
              event.preventDefault();
              if (window.scrollY > 0) {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else if (location.pathname + location.search !== tab.path) {
                void navigate(tab.path);
              }
            }}
            className={cn(
              // Labels scale down slightly on narrow phones so "Transactions" always fits in full.
              'relative grid min-w-0 content-center justify-items-center gap-0.5 text-[length:clamp(0.6875rem,3.1vw,0.8125rem)] font-medium text-muted',
              'transition-colors duration-[var(--dur-short)] hover:text-ink',
              'focus-visible:rounded-inner focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus',
              variant === 'rail' && 'py-1',
              active && 'font-semibold text-ink',
            )}
          >
            <span data-icon-slot="" className="grid h-[30px] w-14 place-items-center rounded-pill">
              {/* Outline to filled: the active icon fills its own shape in its colour (Lucide has no
                  filled set; a partial fill keeps inner details such as the gear's hole readable). */}
              <Icon
                fill="currentColor"
                className={cn(
                  'size-6 transition-[transform,color,fill-opacity] duration-[var(--dur-short)] ease-[var(--ease-out)]',
                  active ? 'scale-110 text-accent-text [fill-opacity:0.32]' : 'scale-100 [fill-opacity:0]',
                )}
                aria-hidden="true"
              />
            </span>
            <span className="max-w-full truncate tracking-[-0.01em]">{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
