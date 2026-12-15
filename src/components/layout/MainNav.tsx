import { NavLink, useLocation, useNavigate } from 'react-router';
import { TABS, tabForPath } from '@/constants/navigation';
import { cn } from '@/utils/cn';

/**
 * The five destinations: a bottom bar under 600dp, a rail from 600dp (UI_DESIGN_GUIDELINES §19).
 * Re-tapping the current tab scrolls to top, then returns to the tab's root.
 *
 * Switching tabs runs as a view transition (where the WebView supports it): the selection pill
 * slides from the old tab to the new one and the page fades in, while the bars stay still. It
 * animates snapshots only, so screens are not remounted or reloaded and nothing waits on it. Off
 * under reduced motion (app.css).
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
          ? 'glass pb-safe fixed inset-x-0 bottom-0 z-[var(--z-nav)] grid [view-transition-name:main-nav] h-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px))] grid-cols-5 wide:hidden'
          : 'pt-safe pl-safe fixed inset-y-0 left-0 z-[var(--z-nav)] [view-transition-name:main-rail] hidden w-[var(--rail-w)] content-start gap-2 bg-paper-2 py-4 wide:grid',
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
            viewTransition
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
              // A quick press response on touch.
              'active:[&>span:first-child]:scale-95',
              'focus-visible:rounded-inner focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus',
              variant === 'rail' && 'py-1',
              active && 'font-semibold text-ink',
            )}
          >
            <span
              className={cn(
                'relative grid h-[30px] w-14 place-items-center rounded-pill transition-transform duration-[var(--dur-micro)]',
                active && 'text-accent-text',
              )}
            >
              {active ? (
                // The selection pill. Its transition name lets it slide between tabs.
                <span
                  aria-hidden="true"
                  className={cn(
                    'nav-pill absolute inset-0 rounded-pill bg-accent-tint',
                    variant === 'bar'
                      ? '[view-transition-name:nav-pill-bar]'
                      : '[view-transition-name:nav-pill-rail]',
                  )}
                />
              ) : null}
              <Icon
                className={cn(
                  'relative size-6 transition-transform duration-[var(--dur-short)] ease-[var(--ease-out)]',
                  active && 'scale-110',
                )}
                aria-hidden="true"
              />
            </span>
            <span className="max-w-full truncate px-0.5">{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
