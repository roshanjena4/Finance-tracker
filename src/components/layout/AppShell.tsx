import { useCallback, useMemo, useState } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';
import { isRouteMeta, type RouteMeta } from '@/constants/navigation';
import { useAndroidBackButton } from '@/hooks/use-android-back-button';
import { cn } from '@/utils/cn';
import { MainNav } from './MainNav';
import { NumberKeypadHost } from './NumberKeypad';
import { ScreenChromeContext, type ScreenChrome } from './screen-chrome';
import { TopBar } from './TopBar';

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
  const inSettings = pathname === '/settings' || pathname.startsWith('/settings/');
  // The account form serves cards too; name it for what is being added.
  const isCardForm = pathname === '/accounts/new' && search.includes('kind=credit_card');
  const title = isCardForm ? 'New card' : meta.title;
  useAndroidBackButton();

  // Form screens dock a Save/Cancel bar; the bottom navigation steps aside while one is shown.
  const [dockedBars, setDockedBars] = useState(0);
  const dockActionBar = useCallback(() => {
    setDockedBars((n) => n + 1);
    return () => {
      setDockedBars((n) => n - 1);
    };
  }, []);
  const chrome = useMemo<ScreenChrome>(() => ({ dockActionBar }), [dockActionBar]);
  const formOpen = dockedBars > 0;

  return (
    <ScreenChromeContext value={chrome}>
      <NumberKeypadHost>
        <div className="min-h-dvh wide:pl-[var(--rail-w)]">
          <MainNav variant="rail" />
          <TopBar title={title} back={meta.back ?? false} showSettings={!inSettings} />
          <main
            id="main"
            className={cn(
              'mx-auto w-full max-w-[var(--list-max)] px-[var(--screen-pad)] pt-2',
              // Room for whatever is docked at the bottom: the navigation bar, or (on a form) the
              // form's own spacer. The open number keypad adds its height.
              formOpen
                ? 'pb-0'
                : 'pb-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px)+var(--space-xl)+var(--keypad-h,0px))] wide:pb-[calc(var(--space-xl)+var(--keypad-h,0px))]',
            )}
          >
            <Outlet />
          </main>
          {formOpen ? null : <MainNav variant="bar" />}
        </div>
      </NumberKeypadHost>
    </ScreenChromeContext>
  );
}
