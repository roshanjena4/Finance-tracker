import { ArrowLeft, Lock, Settings } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useSecurity } from '@/app/security/security-context';
import { IconButton } from '@/components/common/IconButton';
import { cn } from '@/utils/cn';

export interface TopBarProps {
  title: string;
  back?: boolean;
  /** Screen-specific actions (Search, …) shown before Settings. */
  actions?: ReactNode;
  showSettings?: boolean;
}

export function TopBar({ title, back = false, actions, showSettings = true }: TopBarProps) {
  const navigate = useNavigate();
  const { lock } = useSecurity();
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
        'pt-safe sticky top-0 z-[var(--z-sticky)] bg-paper [view-transition-name:top-bar] transition-[background-color,box-shadow] duration-[var(--dur-short)]',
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
        {actions}
        <IconButton
          label="Lock now"
          onClick={() => {
            void lock();
          }}
        >
          <Lock className="size-6" aria-hidden="true" />
        </IconButton>
        {showSettings ? (
          <IconButton
            label="Settings"
            onClick={() => {
              void navigate('/settings');
            }}
          >
            <Settings className="size-6" aria-hidden="true" />
          </IconButton>
        ) : null}
      </div>
    </header>
  );
}
