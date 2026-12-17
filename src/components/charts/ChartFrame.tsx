import { Table2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface LegendItem {
  label: string;
  /** A Tailwind background class from the chart tokens, e.g. bg-chart-income. */
  swatch: string;
}

/**
 * Every chart's frame (UI_DESIGN_GUIDELINES §16): a title, a legend when there are two or more
 * series, and a table view of the same numbers so nothing depends on seeing the chart.
 * Charts only draw precomputed figures; no money maths happens in chart components.
 */
export function ChartFrame({
  title,
  legend,
  table,
  children,
  className,
}: {
  title: string;
  legend?: LegendItem[];
  table: ReactNode;
  children: ReactNode;
  className?: string | undefined;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('grid gap-2', className)}>
      <div className="flex min-h-[var(--touch)] items-center justify-between gap-3">
        <h2 id={id} className="text-md">
          {title}
        </h2>
        <button
          type="button"
          aria-pressed={showTable}
          onClick={() => {
            setShowTable((v) => !v);
          }}
          className="inline-flex min-h-[var(--touch)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Table2 className="size-4" aria-hidden="true" />
          {showTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {legend && legend.length > 1 && !showTable ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('size-3 rounded-[3px]', item.swatch)} />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      {showTable ? <div className="overflow-x-auto">{table}</div> : <div aria-hidden="true">{children}</div>}
      {/* Screen readers always get the table; the drawing is hidden from them. */}
      {!showTable ? <div className="sr-only">{table}</div> : null}
    </section>
  );
}

/** A plain figures table for ChartFrame. */
export function FiguresTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
}) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-rule text-left text-muted">
          {columns.map((c, i) => (
            <th key={c} scope="col" className={cn('py-2 font-medium', i > 0 && 'text-right')}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-b border-rule">
            {r.cells.map((cell, i) => (
              <td key={i} className={cn('py-2 tabular-nums', i > 0 && 'text-right')}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
