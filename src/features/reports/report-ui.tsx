import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { AmountText, type AmountKind } from '@/components/common/AmountText';
import { formatINRInline } from '@/domain/money/money';
import { cn } from '@/utils/cn';

/**
 * A figure inside a 2×2 stat card. The size steps down on narrow phones so a lakh-sized amount
 * still fits half the screen width.
 */
export function StatAmount({ value, kind = 'balance' }: { value: number; kind?: AmountKind }) {
  return (
    <span className="[&_.num]:text-[clamp(1rem,4.8vw,var(--text-md))]">
      <AmountText value={value} kind={kind} size="stat" />
    </span>
  );
}

/** A label and a value on one ruled line, for lists inside cards. */
export function Row({
  label,
  detail,
  children,
  strong,
}: {
  label: string;
  detail?: string | undefined;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="grid min-h-[var(--row-1)] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-rule py-2 last:border-b-0">
      <span className="min-w-0">
        <span className={strong ? 'block font-medium' : 'block text-ink-2'}>{label}</span>
        {detail ? <span className="block text-sm text-muted">{detail}</span> : null}
      </span>
      {children}
    </div>
  );
}

/**
 * The change between two figures as a chip: an arrow, the amount, and a colour that says whether
 * the change is good news (from the service: more spending is red, less is green). Words for
 * screen readers; never colour alone.
 */
export function DeltaChip({ change, favourable }: { change: number; favourable: boolean | null }) {
  if (change === 0)
    return (
      <span className="inline-flex items-center gap-1 rounded-pill bg-paper-3 px-2 py-0.5 text-sm text-ink-2">
        <Minus className="size-3.5" aria-hidden="true" />
        No change
      </span>
    );
  const up = change > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-pill px-2 py-0.5 text-sm font-medium tabular-nums',
        favourable
          ? 'bg-[color-mix(in_oklab,var(--color-income)_16%,var(--color-paper-2))] text-income'
          : 'bg-error-tint text-error',
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{up ? 'Up' : 'Down'} </span>
      <span className="truncate">
        {up ? '+' : '−'}
        {formatINRInline(Math.abs(change))}
      </span>
    </span>
  );
}
