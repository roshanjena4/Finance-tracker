import { NavLink, useLocation, useNavigate } from 'react-router';
import { TABS, tabForPath } from '@/constants/navigation';
import { cn } from '@/utils/cn';

/**
 * The five destinations: a bottom bar under 600dp, a rail from 600dp (UI_DESIGN_GUIDELINES §19).
 * Re-tapping the current tab scrolls to top, then returns to the tab's root.
 */
export function MainNav({ variant }: { variant: 'bar' | 'rail' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentTab = tabForPath(location.pathname);

  return (
    <nav
      aria-label="Main"
      className={cn(
        variant === 'bar'
          ? 'glass pb-safe fixed inset-x-0 bottom-0 z-[var(--z-nav)] grid h-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px))] grid-cols-5 wide:hidden'
          : 'pt-safe pl-safe fixed inset-y-0 left-0 z-[var(--z-nav)] hidden w-[var(--rail-w)] content-start gap-2 bg-paper-2 py-4 wide:grid',
      )}
    >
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
              } else if (location.pathname !== tab.path) {
                void navigate(tab.path);
              }
            }}
            className={cn(
              'grid min-w-0 content-center justify-items-center gap-0.5 text-xs font-medium text-muted',
              'transition-colors duration-[var(--dur-short)] hover:text-ink',
              'focus-visible:rounded-inner focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus',
              variant === 'rail' && 'py-1',
              active && 'font-semibold text-ink',
            )}
          >
            <span
              className={cn(
                'grid h-[30px] w-14 place-items-center rounded-pill transition-colors duration-[var(--dur-short)]',
                active && 'bg-accent-tint text-accent-text',
              )}
            >
              <Icon className="size-6" aria-hidden="true" />
            </span>
            <span className="max-w-full truncate px-0.5">{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
