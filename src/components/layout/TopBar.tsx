import { ArrowLeft, Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { IconButton } from '@/components/common/IconButton';
import { cn } from '@/utils/cn';
import { HeaderMenu } from './HeaderMenu';
import type { HeaderMenuItem, ScreenHeader } from './screen-chrome';

export interface TopBarProps {
  title: string;
  back?: boolean;
  /** The screen's ⋮ actions (Edit, Archive…), when it has any. */
  menu?: readonly HeaderMenuItem[] | undefined;
  /** How many notifications need attention; shows a dot on the bell. */
  alerts?: number;
  /** One screen-specific icon action before the bell (e.g. the pencil to edit). */
  action?: ScreenHeader['action'];
  /** The bell shows on the five tab screens only. */
  showBell?: boolean;
}

/**
 * The header: back arrow on pushed screens, the screen's name, its ⋮ menu if any, and the
 * notifications bell (owner's decision, December 2026: no other header actions).
 */
export function TopBar({ title, back = false, menu, alerts = 0, action, showBell = true }: TopBarProps) {
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 4);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <header
      className={cn(
        'pt-safe sticky top-0 z-[var(--z-sticky)] bg-paper transition-[background-color,box-shadow] duration-[var(--dur-short)]',
        scrolled && 'glass',
      )}
    >
      <div className="flex h-[var(--topbar-h)] items-center gap-1 pl-[var(--screen-pad)] pr-1">
        {back ? (
          <IconButton
            label="Back"
            className="-ml-3"
            onClick={() => {
              void navigate(-1);
            }}
          >
            <ArrowLeft className="size-6" aria-hidden="true" />
          </IconButton>
        ) : null}
        <h1 className="min-w-0 flex-1 truncate text-lg">{title}</h1>
        {action ? (
          <IconButton label={action.label} onClick={action.onSelect}>
            {action.icon}
          </IconButton>
        ) : null}
        {menu && menu.length > 0 ? <HeaderMenu items={menu} /> : null}
        {showBell ? (
          <IconButton
            label={alerts > 0 ? `Notifications, ${String(alerts)} need attention` : 'Notifications'}
            className="relative"
            onClick={() => {
              void navigate('/notifications');
            }}
          >
            <Bell className="size-6" aria-hidden="true" />
            {alerts > 0 ? (
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 size-2.5 rounded-pill bg-error ring-2 ring-paper"
              />
            ) : null}
          </IconButton>
        ) : null}
      </div>
    </header>
  );
}
