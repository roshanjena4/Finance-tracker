import { useCallback, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { openOverlayCount } from '@/app/back-stack';
import { TABS, isRouteMeta, tabForPath, type RouteMeta } from '@/constants/navigation';
import { useAndroidBackButton } from '@/hooks/use-android-back-button';
import { useSwipe } from '@/hooks/use-swipe';
import { cn } from '@/utils/cn';
import { MainNav } from './MainNav';
import { ScreenChromeContext, type ScreenChrome, type ScreenHeader, type SwipeTabs } from './screen-chrome';
import { TopBar } from './TopBar';
import { useAlertCount } from './use-alert-count';

function useRouteMeta(): RouteMeta {
  const matches = useMatches();
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const handle = matches[i]?.handle;
    if (isRouteMeta(handle)) return handle;
  }
  return { title: 'Finance' };
}

/** Top bar, the screen, and the main navigation. Screens render only their content. */
export function AppShell() {
  const meta = useRouteMeta();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // The account form serves cards too; name it for what is being added.
  const isCardForm = pathname === '/accounts/new' && search.includes('kind=credit_card');
  const alerts = useAlertCount();
  useAndroidBackButton();

  // Form screens dock a Save/Cancel bar; the bottom navigation steps aside while one is shown.
  const [dockedBars, setDockedBars] = useState(0);
  const dockActionBar = useCallback(() => {
    setDockedBars((n) => n + 1);
    return () => {
      setDockedBars((n) => n - 1);
    };
  }, []);

  // Detail screens name themselves and add a ⋮ menu.
  const [header, setHeaderState] = useState<ScreenHeader | null>(null);
  const setHeader = useCallback((next: ScreenHeader) => {
    setHeaderState(next);
    return () => {
      setHeaderState((current) => (current === next ? null : current));
    };
  }, []);

  // Screens with inner tabs let a swipe move through them first.
  const swipeTabsRef = useRef<SwipeTabs | null>(null);
  const registerSwipeTabs = useCallback((tabs: SwipeTabs) => {
    swipeTabsRef.current = tabs;
    return () => {
      if (swipeTabsRef.current === tabs) swipeTabsRef.current = null;
    };
  }, []);

  const chrome = useMemo<ScreenChrome>(
    () => ({ dockActionBar, setHeader, registerSwipeTabs }),
    [dockActionBar, setHeader, registerSwipeTabs],
  );
  const formOpen = dockedBars > 0;
  // The bottom bar shows on the five tab screens only; pushed screens (back arrow) and forms
  // use the whole height (owner's decision, December 2026).
  const showNav = !formOpen && !meta.back;
  const title = header?.title ?? (isCardForm ? 'New card' : meta.title);

  // Which way the screen slides in: towards the tab (or inner tab) the person moved to.
  const tabIndex = TABS.findIndex((t) => t.path === tabForPath(pathname));
  const [lastIndex, setLastIndex] = useState(tabIndex);
  const [direction, setDirection] = useState<'right' | 'left'>('right');
  if (tabIndex !== lastIndex) {
    setDirection(tabIndex > lastIndex ? 'right' : 'left');
    setLastIndex(tabIndex);
  }

  // WhatsApp-style swipes: through the screen's inner tabs, then on to the next bottom tab (tab
  // roots only; a pushed screen keeps its swipe for its own inner tabs).
  const mainRef = useRef<HTMLElement>(null);
  const onSwipe = useCallback(
    (to: 'next' | 'previous') => {
      if (openOverlayCount() > 0) return;
      const step = to === 'next' ? 1 : -1;
      const inner = swipeTabsRef.current;
      if (inner) {
        const target = inner.index + step;
        if (target >= 0 && target < inner.count) {
          setDirection(step > 0 ? 'right' : 'left');
          inner.go(target);
          return;
        }
      }
      if (meta.back) return;
      const next = TABS[tabIndex + step];
      if (next) void navigate(next.path);
    },
    [meta.back, tabIndex, navigate],
  );
  useSwipe(mainRef, onSwipe, !formOpen);

  return (
    <ScreenChromeContext value={chrome}>
      <div
        className="min-h-dvh wide:pl-[var(--rail-w)]"
        // How far above the bottom edge floating buttons sit: over the bar when it is shown.
        style={{ '--nav-offset': showNav ? 'var(--navbar-h)' : '0px' } as React.CSSProperties}
      >
        <MainNav variant="rail" />
        <TopBar
          title={title}
          back={meta.back ?? false}
          menu={header?.menu}
          action={header?.action}
          alerts={alerts}
        />
        <main
          ref={mainRef}
          id="main"
          className={cn(
            'mx-auto w-full max-w-[var(--list-max)] px-[var(--screen-pad)] pt-2',
            // Room for whatever is docked at the bottom: the navigation bar, or (on a form) the
            // form's own spacer.
            formOpen
              ? 'pb-0'
              : 'pb-[calc(var(--nav-offset)+env(safe-area-inset-bottom,0px)+var(--space-xl))] wide:pb-[var(--space-xl)]',
          )}
        >
          {/* Keyed by tab: switching tabs replays the slide-in; moving within a tab does not. */}
          <div
            key={tabIndex}
            className={cn(
              direction === 'right'
                ? 'motion-safe:animate-[enter-from-right_var(--dur-short)_var(--ease-out)_backwards]'
                : 'motion-safe:animate-[enter-from-left_var(--dur-short)_var(--ease-out)_backwards]',
            )}
          >
            <Outlet />
          </div>
        </main>
        {showNav ? <MainNav variant="bar" /> : null}
      </div>
    </ScreenChromeContext>
  );
}
