import type { ReactNode } from 'react';
import { formatINRInline } from '@/domain/money/money';

export interface BreakdownRow {
  key: string;
  label: string;
  detail?: string | undefined;
  icon?: ReactNode;
  amount: number;
}

/**
 * Ranked horizontal bars for one measure (spending by category, account or payment method). The
 * row label carries identity, so the bars share one colour; the value sits at the tip. Widths are
 * proportions of the largest row, worked out here only for drawing.
 */
export function BreakdownBars({ rows, label }: { rows: BreakdownRow[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(0, r.amount)));
  return (
    <ul aria-label={label} className="grid gap-3">
      {rows.map((r) => (
        <li key={r.key} className="grid gap-1">
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              {r.icon}
              <span className="min-w-0">
                <span className="block truncate">{r.label}</span>
                {r.detail ? <span className="block truncate text-sm text-muted">{r.detail}</span> : null}
              </span>
            </span>
            <span className="shrink-0 tabular-nums">{formatINRInline(r.amount)}</span>
          </div>
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-paper-3">
            <div
              className="h-full w-full origin-left rounded-pill bg-chart-expense"
              style={{ transform: `scaleX(${String(Math.max(0, r.amount) / max)})` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
