import { Outlet, useLocation, useMatches } from 'react-router';
import { isRouteMeta, type RouteMeta } from '@/constants/navigation';
import { useAndroidBackButton } from '@/hooks/use-android-back-button';
import { MainNav } from './MainNav';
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

  return (
    <div className="min-h-dvh wide:pl-[var(--rail-w)]">
      <MainNav variant="rail" />
      <TopBar title={title} back={meta.back ?? false} showSettings={!inSettings} />
      <main
        id="main"
        className="mx-auto w-full max-w-[var(--list-max)] px-[var(--screen-pad)] pb-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px)+var(--space-xl))] pt-2 wide:pb-[var(--space-xl)]"
      >
        <Outlet />
      </main>
      <MainNav variant="bar" />
    </div>
  );
}
