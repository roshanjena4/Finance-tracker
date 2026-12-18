import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { NavigationType, Outlet, useLocation, useMatches, useNavigationType } from 'react-router';
import { TABS, isRouteMeta, tabForPath, type RouteMeta } from '@/constants/navigation';
import { useAndroidBackButton } from '@/hooks/use-android-back-button';
import { useKeyboardOpen } from '@/hooks/use-keyboard-open';
import { cn } from '@/utils/cn';
import { MainNav } from './MainNav';
import { ScreenChromeContext, type ScreenChrome, type ScreenHeader } from './screen-chrome';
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
  const { pathname, search } = useLocation();
  const navigationType = useNavigationType();
  // The account form serves cards too; name it for what is being added.
  const isCardForm = pathname === '/accounts/new' && search.includes('kind=credit_card');
  const alerts = useAlertCount();
  const keyboardOpen = useKeyboardOpen();
  useAndroidBackButton();

  // Form screens dock a Save bar; the bottom navigation steps aside while one is shown.
  const [dockedBars, setDockedBars] = useState(0);
  const dockActionBar = useCallback(() => {
    setDockedBars((n) => n + 1);
    return () => {
      setDockedBars((n) => n - 1);
    };
  }, []);

  // Detail screens name themselves and add a pencil and a ⋮ menu.
  const [header, setHeaderState] = useState<ScreenHeader | null>(null);
  const setHeader = useCallback((next: ScreenHeader) => {
    setHeaderState(next);
    return () => {
      setHeaderState((current) => (current === next ? null : current));
    };
  }, []);

  const chrome = useMemo<ScreenChrome>(() => ({ dockActionBar, setHeader }), [dockActionBar, setHeader]);
  const formOpen = dockedBars > 0;
  const tabRoot = !meta.back;
  const title = header?.title ?? (isCardForm ? 'New card' : meta.title);

  // The bottom bar shows on the five tab screens only, and never rides above the keyboard: while
  // the keyboard is open it steps aside (Capacitor shrinks the window to the space above it).
  const showNav = !formOpen && tabRoot && !keyboardOpen;
  // How far above the bottom edge floating buttons sit (over the bar when it is shown). Set on
  // <html> before paint, because the "+" and the Save bar render in <body>, outside this tree.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--nav-offset', showNav ? 'var(--navbar-h)' : '0px');
  }, [showNav]);

  // Page transitions (owner's brief, December 2026): a new page comes in from the right, going
  // back brings the previous one in from the left, and switching bottom tabs follows their order.
  const tabIndex = TABS.findIndex((t) => t.path === tabForPath(pathname));
  const [last, setLast] = useState({ pathname, tabIndex });
  const [direction, setDirection] = useState<'right' | 'left'>('right');
  if (pathname !== last.pathname) {
    const switchedTab = tabIndex !== last.tabIndex && tabRoot;
    setDirection(
      switchedTab
        ? tabIndex > last.tabIndex
          ? 'right'
          : 'left'
        : navigationType === NavigationType.Pop
          ? 'left'
          : 'right',
    );
    setLast({ pathname, tabIndex });
  }

  return (
    <ScreenChromeContext value={chrome}>
      <div className="min-h-dvh wide:pl-[var(--rail-w)]">
        <MainNav variant="rail" />
        <TopBar
          title={title}
          back={meta.back ?? false}
          menu={header?.menu}
          action={header?.action}
          alerts={alerts}
          // The bell belongs to the five tab screens; pages and forms keep their header clean.
          showBell={tabRoot}
        />
        <main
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
          {/* Keyed by page: each navigation replays the slide-in; changes within a page (inner
              tabs, filters in the address) do not. Fixed elements render in <body>, so this
              wrapper's brief transform cannot move them. */}
          <div
            key={pathname}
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
