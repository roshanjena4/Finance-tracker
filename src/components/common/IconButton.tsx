import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required: an icon-only control must say what it does. */
  label: string;
  children: ReactNode;
}

export function IconButton({ label, children, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid size-[var(--touch)] shrink-0 place-items-center rounded-pill text-ink-2',
        'transition-[background-color,color,transform] duration-[var(--dur-short)] ease-[var(--ease-out)]',
        'hover:bg-paper-3 hover:text-ink active:scale-[0.94]',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
        'disabled:pointer-events-none disabled:opacity-55',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
