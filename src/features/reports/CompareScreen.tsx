import { ArrowDown, ArrowUp } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { TextField } from '@/components/forms/TextField';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { addMonths, isBudgetMonth, monthName, monthOf } from '@/domain/budgets/budget';
import type { InvestmentType } from '@/domain/investments/types';
import { formatINRInline } from '@/domain/money/money';
import type { CompareRow } from '@/services/report-service';
import { todayLocal } from '@/utils/dates';

function Change({ row }: { row: CompareRow }) {
  if (row.change === 0) return <span className="text-sm text-muted">No change</span>;
  const up = row.change > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1 text-sm tabular-nums text-ink-2">
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{up ? 'Up' : 'Down'} </span>
      {formatINRInline(Math.abs(row.change))}
      {row.percent !== null ? ` (${String(Math.abs(row.percent))}%)` : ''}
    </span>
  );
}

function Table({ title, rows, a, b }: { title: string; rows: CompareRow[]; a: string; b: string }) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-1">
      <SectionHeader title={title} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-rule text-left text-muted">
              <th scope="col" className="py-2 font-medium">
                Item
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {monthName(a)}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {monthName(b)}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-rule">
                <th scope="row" className="py-2 text-left font-normal">
                  {r.label}
                  {r.group ? <span className="block text-muted">{r.group}</span> : null}
                </th>
                <td className="py-2 text-right tabular-nums">{formatINRInline(r.a)}</td>
                <td className="py-2 text-right tabular-nums">{formatINRInline(r.b)}</td>
                <td className="py-2 text-right">
                  <Change row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Two months side by side, in detail (MASTER_REQUIREMENTS §15). */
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
  const data = useLoad((s) => s.reports.compare(a, b, today), [a, b, today]);
  const set = (key: 'a' | 'b', value: string) => {
    if (!isBudgetMonth(value)) return;
    setParams({ a, b, [key]: value }, { replace: true });
  };

  return (
    <div className="grid gap-6 pb-8">
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="First month"
          type="month"
          value={a}
          max={current}
          onChange={(e) => {
            set('a', e.target.value);
          }}
        />
        <TextField
          label="Second month"
          type="month"
          value={b}
          max={current}
          onChange={(e) => {
            set('b', e.target.value);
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
      {data.status === 'ready' ? (
        <>
          <Table title="Summary" rows={data.data.summary} a={a} b={b} />
          <Table title="Categories" rows={data.data.categories} a={a} b={b} />
          <Table title="Subcategories" rows={data.data.subcategories} a={a} b={b} />
          <Table title="Spending by account" rows={data.data.accounts} a={a} b={b} />
          <Table title="Spending by payment method" rows={data.data.methods} a={a} b={b} />
          {data.data.budgets.length > 0 ? (
            <section className="grid gap-1">
              <SectionHeader title="Budgets" />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <caption className="sr-only">Budgets</caption>
                  <thead>
                    <tr className="border-b border-rule text-left text-muted">
                      <th scope="col" className="py-2 font-medium">
                        Budget
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        {monthName(a)}
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        {monthName(b)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data.budgets.map((r) => (
                      <tr key={r.key} className="border-b border-rule">
                        <th scope="row" className="py-2 text-left font-normal">
                          {r.label}
                        </th>
                        {(
                          [
                            [r.aBudget, r.aSpent],
                            [r.bBudget, r.bSpent],
                          ] as const
                        ).map(([budget, spent], i) => (
                          <td key={i} className="py-2 text-right tabular-nums">
                            {budget === null ? (
                              <span className="text-muted">No budget</span>
                            ) : (
                              `${formatINRInline(spent)} of ${formatINRInline(budget)}`
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
          <Table
            title="Investments by type"
            rows={data.data.investments.map((r) => ({
              ...r,
              label: INVESTMENT_TYPE_LABEL[r.key as InvestmentType],
            }))}
            a={a}
            b={b}
          />
          <Table title="Assets" rows={data.data.assets} a={a} b={b} />
          <Table title="Liabilities" rows={data.data.liabilities} a={a} b={b} />
          <p className="text-sm text-muted">Balances are at each month’s end; this month uses today.</p>
        </>
      ) : null}
    </div>
  );
}
