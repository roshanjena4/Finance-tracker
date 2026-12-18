import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/**
 * Shared surfaces for the December 2026 redesign. "White cards" in the brief are the theme's
 * raised surface (paper-2): cream-white in light mode, a lifted slate in dark mode.
 */
export const cardClass = 'squircle rounded-card bg-paper-2 shadow-raised';

/** A titled card section. */
export function Card({
  title,
  action,
  children,
  className,
  labelledBy,
}: {
  title?: ReactNode;
  /** Shown at the right of the title row (a link, a toggle). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  const autoId = useId();
  const titleId = labelledBy ?? autoId;
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={cn(cardClass, 'grid gap-3 p-4', className)}
    >
      {title || action ? (
        <div className="flex min-h-[var(--control-h-compact)] items-center justify-between gap-3">
          {title ? (
            <h2 id={titleId} className="text-md">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** What a stat means, as a colour token: income and positive green, spending and debt red. */
export type StatTone = 'income' | 'expense' | 'accent' | 'owed' | 'neutral';

const TONE_VAR: Record<StatTone, string> = {
  income: '--color-income',
  expense: '--color-error',
  accent: '--color-accent-text',
  owed: '--color-owed-text',
  neutral: '--color-ink-2',
};

/**
 * One figure in a 2×2 bento grid: an icon in its tone, a label, the value, and an optional small
 * footer (a badge, a comparison). Put four in a <StatGrid>.
 */
export function StatCard({
  icon,
  label,
  tone = 'neutral',
  children,
  footer,
  className,
}: {
  icon: ReactNode;
  label: string;
  tone?: StatTone;
  /** The value, usually an AmountText. */
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(cardClass, 'grid min-w-0 content-start gap-1.5 p-4', className)}>
      <span aria-hidden="true" className="[&>svg]:size-5" style={{ color: `var(${TONE_VAR[tone]})` }}>
        {icon}
      </span>
      <span className="truncate text-sm text-ink-2">{label}</span>
      <span className="min-w-0">{children}</span>
      {footer ? <span className="min-w-0">{footer}</span> : null}
    </div>
  );
}

/** Two columns on phones; cards keep equal height per row. */
export function StatGrid({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div role={label ? 'group' : undefined} aria-label={label} className="grid grid-cols-2 gap-3">
      {children}
    </div>
  );
}

/**
 * A card that opens and closes: the summary line (a label and a useful total) is always shown;
 * the details only when open.
 */
export function Accordion({
  title,
  summary,
  icon,
  children,
  defaultOpen = false,
}: {
  title: ReactNode;
  /** Shown beside or under the title while closed and open, e.g. a total or "10% · Due Dec 2028". */
  summary?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <section className={cn(cardClass, 'grid')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((v) => !v);
        }}
        className="grid min-h-[var(--row-1)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-card px-4 py-3 text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        {icon ? (
          <span aria-hidden="true" className="text-ink-2 [&>svg]:size-5">
            {icon}
          </span>
        ) : (
          <span />
        )}
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate font-medium">{title}</span>
          {summary ? <span className="min-w-0 text-sm text-ink-2">{summary}</span> : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-5 text-muted transition-transform duration-[var(--dur-short)] ease-[var(--ease-out)]',
            open && 'rotate-180',
          )}
        />
      </button>
      {open ? (
        <div
          id={panelId}
          className="border-t border-rule px-4 pt-2 pb-4 motion-safe:animate-[rise-in_var(--dur-short)_var(--ease-out)_backwards]"
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}

/**
 * A horizontal bar for a share or progress, in the meaning's colour (income green, spending red).
 * Grows in with a transform; still under reduced motion.
 */
export function MeterBar({
  percent,
  tone,
  className,
}: {
  /** 0–100; larger values are drawn full. */
  percent: number;
  tone: StatTone;
  className?: string;
}) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <span aria-hidden="true" className={cn('block h-2 overflow-hidden rounded-pill bg-paper-3', className)}>
      <span
        className="block h-full origin-left rounded-pill motion-safe:animate-[grow-x_var(--dur-long)_var(--ease-out)_both]"
        style={{ background: `var(${TONE_VAR[tone]})`, transform: `scaleX(${String(p / 100)})` }}
      />
    </span>
  );
}
