import dayjs from 'dayjs';
import { ArrowLeftRight, Landmark, PiggyBank, TrendingDown, TrendingUp } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Accordion, Card, StatCard, StatGrid, type StatTone } from '@/components/common/Surface';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { CompareBars } from '@/components/charts/CompareBars';
import { addMonths, isBudgetMonth, monthOf } from '@/domain/budgets/budget';
import type { InvestmentType } from '@/domain/investments/types';
import { formatINRInline } from '@/domain/money/money';
import type { CompareRow, HeadlineChange } from '@/services/report-service';
import { todayLocal } from '@/utils/dates';
import { DeltaChip, Row, StatAmount } from './report-ui';

const BY = [
  { value: 'category', label: 'Category' },
  { value: 'account', label: 'Account' },
  { value: 'method', label: 'Method' },
] as const;
type By = (typeof BY)[number]['value'];

const shortMonth = (m: string) => dayjs(`${m}-01`).format('MMM YYYY');
const tinyMonth = (m: string) => dayjs(`${m}-01`).format('MMM');

const HEADLINE: Record<HeadlineChange['key'], { icon: ReactNode; tone: StatTone }> = {
  income: { icon: <TrendingUp />, tone: 'income' },
  expenses: { icon: <TrendingDown />, tone: 'expense' },
  savings: { icon: <PiggyBank />, tone: 'accent' },
  'net-worth': { icon: <Landmark />, tone: 'neutral' },
};

/** A month chooser that reads "Nov 2026 ▾"; the native month picker does the choosing. */
function MonthPick({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string;
  max: string;
  onChange: (month: string) => void;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="relative grid min-h-[var(--control-h)] min-w-0 place-items-center rounded-inner bg-paper-2 px-2 shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus-within:shadow-[inset_0_0_0_2px_var(--color-focus)]"
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="truncate font-medium">
        {shortMonth(value)} ▾
      </span>
      <input
        id={id}
        type="month"
        value={value}
        max={max}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </label>
  );
}

/** Rows of a comparison: both months under the name, the change as a chip. */
function CompareList({
  title,
  rows,
  a,
  b,
  lowerIsBetter = false,
}: {
  title: string;
  rows: CompareRow[];
  a: string;
  b: string;
  lowerIsBetter?: boolean;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-1 pt-2">
      <h3 className="text-sm font-semibold text-ink-2">{title}</h3>
      <div>
        {rows.map((r) => (
          <Row
            key={r.key}
            label={r.group ? `${r.label} (${r.group})` : r.label}
            detail={`${tinyMonth(a)}: ${formatINRInline(r.a)} → ${tinyMonth(b)}: ${formatINRInline(r.b)}`}
          >
            <DeltaChip
              change={r.change}
              favourable={r.change === 0 ? null : lowerIsBetter ? r.change < 0 : r.change > 0}
            />
          </Row>
        ))}
      </div>
    </section>
  );
}

/** Two months side by side (MASTER_REQUIREMENTS §15). */
export function CompareScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const current = monthOf(today);
  const pick = (key: string, fallback: string) => {
    const v = params.get(key);
    return v && isBudgetMonth(v) && v <= current ? v : fallback;
  };
  const b = pick('b', current);
  const a = pick('a', addMonths(b, -1));
  const [by, setBy] = useState<By>('category');
  const data = useLoad((s) => s.reports.compare(a, b, today), [a, b, today]);
  const set = (next: { a: string; b: string }) => {
    if (!isBudgetMonth(next.a) || !isBudgetMonth(next.b)) return;
    setParams(next, { replace: true });
  };

  return (
    <div className="grid gap-4 pb-8">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <MonthPick
          label="First month"
          value={a}
          max={current}
          onChange={(m) => {
            set({ a: m, b });
          }}
        />
        <IconButton
          label="Swap the months"
          onClick={() => {
            set({ a: b, b: a });
          }}
        >
          <ArrowLeftRight className="size-5" aria-hidden="true" />
        </IconButton>
        <MonthPick
          label="Second month"
          value={b}
          max={current}
          onChange={(m) => {
            set({ a, b: m });
          }}
        />
      </div>
      {data.status === 'loading' ? <SkeletonRows count={6} label="Comparing" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="The comparison could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const c = data.data;
            const rows = by === 'category' ? c.categories : by === 'account' ? c.accounts : c.methods;
            const snapshot = c.assets.filter((r) => r.key === 'bank' || r.key === 'receivables');
            return (
              <>
                <StatGrid label={`${shortMonth(b)} compared with ${shortMonth(a)}`}>
                  {c.headline.map((h) => (
                    <StatCard
                      key={h.key}
                      icon={HEADLINE[h.key].icon}
                      label={h.label}
                      tone={HEADLINE[h.key].tone}
                      footer={
                        <span className="grid justify-items-start gap-1">
                          <DeltaChip change={h.change} favourable={h.favourable} />
                          <span className="text-sm text-muted">
                            vs {formatINRInline(h.a)} in {tinyMonth(a)}
                          </span>
                        </span>
                      }
                    >
                      <span className="font-semibold">
                        <StatAmount value={h.b} />
                      </span>
                    </StatCard>
                  ))}
                </StatGrid>

                <Card title="Spending breakdown">
                  <SegmentedControl
                    label="Compare spending by"
                    options={BY}
                    value={by}
                    onChange={(v) => {
                      setBy(v);
                    }}
                  />
                  {rows.length === 0 ? (
                    <p className="text-sm text-muted">No spending in either month.</p>
                  ) : (
                    <CompareBars
                      rows={rows}
                      label={`Spending by ${by === 'method' ? 'payment method' : by}`}
                      aLabel={shortMonth(a)}
                      bLabel={shortMonth(b)}
                    />
                  )}
                </Card>

                {snapshot.length > 0 ? (
                  <Card title="Assets">
                    <div>
                      {snapshot.map((r) => (
                        <Row
                          key={r.key}
                          label={r.label}
                          detail={`${tinyMonth(a)}: ${formatINRInline(r.a)} → ${tinyMonth(b)}: ${formatINRInline(r.b)}`}
                        >
                          <DeltaChip change={r.change} favourable={r.change === 0 ? null : r.change > 0} />
                        </Row>
                      ))}
                    </div>
                  </Card>
                ) : null}
                <Accordion
                  title="More comparisons"
                  summary="Subcategories, budgets, investments, all assets and liabilities"
                >
                  <CompareList title="Subcategories" rows={c.subcategories} a={a} b={b} lowerIsBetter />
                  {c.budgets.length > 0 ? (
                    <section className="grid gap-1 pt-2">
                      <h3 className="text-sm font-semibold text-ink-2">Budgets</h3>
                      <div>
                        {c.budgets.map((r) => (
                          <Row
                            key={r.key}
                            label={r.label}
                            detail={[[a, r.aBudget, r.aSpent] as const, [b, r.bBudget, r.bSpent] as const]
                              .map(([m, budget, spent]) =>
                                budget === null
                                  ? `${tinyMonth(m)}: no budget`
                                  : `${tinyMonth(m)}: ${formatINRInline(spent)} of ${formatINRInline(budget)}`,
                              )
                              .join('; ')}
                          >
                            <span />
                          </Row>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  <CompareList
                    title="Investments by type"
                    rows={c.investments.map((r) => ({
                      ...r,
                      label: INVESTMENT_TYPE_LABEL[r.key as InvestmentType],
                    }))}
                    a={a}
                    b={b}
                  />
                  <CompareList title="Assets" rows={c.assets} a={a} b={b} />
                  <CompareList title="Liabilities" rows={c.liabilities} a={a} b={b} lowerIsBetter />
                </Accordion>
                <p className="text-sm text-muted">Balances are at each month’s end; this month uses today.</p>
              </>
            );
          })()
        : null}
    </div>
  );
}
