import type { ReactNode } from 'react';
import { formatINRInline } from '@/domain/money/money';
import { cn } from '@/utils/cn';

export interface BreakdownRow {
  key: string;
  label: string;
  detail?: string | undefined;
  icon?: ReactNode;
  amount: number;
  /** Whole percent of the total, from the service (ReportService withShares). */
  share: number;
}

/**
 * Ranked horizontal bars for one measure (spending by category, account or payment method; income
 * by category). The bar is the row's share of the total, the same figure as its percent label, in
 * the measure's colour: spending red, income green. The row label carries identity, so all bars in
 * one list share that colour.
 */
export function BreakdownBars({
  rows,
  label,
  tone = 'expense',
}: {
  rows: BreakdownRow[];
  label: string;
  tone?: 'expense' | 'income';
}) {
  return (
    <ul aria-label={label} className="grid gap-4">
      {rows.map((r) => (
        <li key={r.key} className="grid gap-1.5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="flex min-w-0 items-center gap-2">
              {r.icon}
              <span className="min-w-0">
                <span className="block truncate">{r.label}</span>
                {r.detail ? <span className="block truncate text-sm text-muted">{r.detail}</span> : null}
              </span>
            </span>
            <span className="grid justify-items-end">
              <span
                className={cn('tabular-nums font-medium', tone === 'income' ? 'text-income' : 'text-ink')}
              >
                {formatINRInline(r.amount)}
              </span>
              <span className="text-sm tabular-nums text-muted">{r.share}%</span>
            </span>
          </div>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-paper-3">
            <div
              className={cn(
                'h-full w-full origin-left rounded-pill motion-safe:animate-[grow-x_var(--dur-long)_var(--ease-out)_both]',
                tone === 'income' ? 'bg-income' : 'bg-expense',
              )}
              style={{ transform: `scaleX(${String(Math.max(0, Math.min(100, r.share)) / 100)})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
