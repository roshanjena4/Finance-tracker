import { formatINRInline } from '@/domain/money/money';
import type { CompareRow } from '@/services/report-service';

/**
 * Two months side by side for each row: one thin bar per month from the same start, the earlier
 * month in the muted series colour and the later month in the accent, with a legend above. Bar
 * lengths are proportions of the largest amount in the list, worked out here only for drawing.
 */
export function CompareBars({
  rows,
  label,
  aLabel,
  bLabel,
}: {
  rows: CompareRow[];
  label: string;
  aLabel: string;
  bLabel: string;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [Math.max(0, r.a), Math.max(0, r.b)]));
  const bar = (value: number, colour: string) => (
    <div aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-paper-3">
      <div
        className={`h-full w-full origin-left rounded-pill motion-safe:animate-[grow-x_var(--dur-long)_var(--ease-out)_both] ${colour}`}
        style={{ transform: `scaleX(${String(Math.max(0, value) / max)})` }}
      />
    </div>
  );
  return (
    <div className="grid gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2" aria-label="Legend">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-muted" />
          {aLabel}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[3px] bg-accent-text" />
          {bLabel}
        </li>
      </ul>
      <ul aria-label={label} className="grid gap-4">
        {rows.map((r) => (
          <li key={r.key} className="grid gap-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="text-sm tabular-nums text-ink-2">
                {formatINRInline(r.a)} → <span className="font-medium text-ink">{formatINRInline(r.b)}</span>
              </span>
            </div>
            <span className="sr-only">
              {aLabel} {formatINRInline(r.a)}, {bLabel} {formatINRInline(r.b)}
            </span>
            {bar(r.a, 'bg-muted')}
            {bar(r.b, 'bg-accent-text')}
          </li>
        ))}
      </ul>
    </div>
  );
}
