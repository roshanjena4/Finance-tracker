import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger' | 'danger-fill';
export type ButtonSize = 'default' | 'compact';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and ignores presses until the work settles (duplicate-submission guard). */
  loading?: boolean;
  /** Label shown while loading, e.g. "Saving". Defaults to the normal label. */
  loadingLabel?: ReactNode;
  icon?: ReactNode;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-ink shadow-[var(--edge-lit)] hover:bg-accent-hi',
  secondary: 'bg-paper-3 text-ink hover:bg-rule',
  text: 'bg-transparent text-accent-text px-3 hover:bg-accent-tint',
  danger: 'bg-paper-3 text-error hover:bg-error-tint',
  'danger-fill': 'bg-error text-error-ink hover:opacity-90',
};

const sizes: Record<ButtonSize, string> = {
  default: 'min-h-[var(--control-h)] px-6 text-base',
  // Compact buttons are 40dp to the eye; the ::before extends the hit area to 48dp.
  compact:
    "relative min-h-[var(--control-h-compact)] px-4 text-sm before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",
};

export function Button({
  variant = 'primary',
  size = 'default',
  loading = false,
  loadingLabel,
  icon,
  className,
  children,
  onClick,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={handleClick}
      className={cn(
        'squircle inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-pill font-semibold leading-none',
        'transition-[background-color,color,transform,opacity] duration-[var(--dur-short)] ease-[var(--ease-out)]',
        'active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:pointer-events-none disabled:opacity-55',
        loading && 'cursor-progress',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  );
}
