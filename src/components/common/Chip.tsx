import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

/** A filter chip. When `onRemove` is given it shows as an applied filter that can be cleared. */
export function Chip({
  children,
  selected = false,
  onClick,
  onRemove,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
}) {
  const base = cn(
    "relative inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-medium before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",
    'transition-colors duration-[var(--dur-short)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    selected || onRemove
      ? 'bg-accent-tint text-ink'
      : 'text-ink-2 shadow-[inset_0_0_0_1px_var(--color-field-edge)] hover:bg-paper-3',
  );
  if (onRemove) {
    return (
      <button
        type="button"
        className={base}
        onClick={onRemove}
        aria-label={`Remove filter: ${typeof children === 'string' ? children : ''}`}
      >
        {children}
        <X className="size-4" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button type="button" className={base} aria-pressed={selected} onClick={onClick}>
      {selected ? <Check className="size-4" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
