import { Rocket, TrendingUp as TrendingUpIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Card, cardClass } from '@/components/common/Surface';
import { INVESTMENT_TYPE_LABEL, IPO_LABEL } from '@/components/finance/labels';
import { formatUnits, type InvestmentType } from '@/domain/investments/types';
import { formatINR } from '@/domain/money/money';
import type { Holding, Portfolio } from '@/services/investment-service';
import { blockedAmount } from '@/services/ipo-service';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';

const GROUPS: { title: string; types: InvestmentType[] }[] = [
  { title: 'Stocks and mutual funds', types: ['stock', 'mutual_fund'] },
  { title: 'Gold and silver', types: ['physical_metal'] },
  { title: 'Deposits', types: ['fixed_deposit', 'recurring_deposit'] },
  { title: 'PPF and EPF', types: ['ppf', 'epf'] },
  { title: 'Other assets', types: ['other_asset'] },
];

const rowLink =
  '-mx-2 grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

function meta(h: Holding): string {
  const i = h.investment;
  if (i.type === 'stock' || i.type === 'mutual_fund') {
    const units = `${formatUnits(h.unitsMilli)} ${i.type === 'stock' ? 'shares' : 'units'}`;
    return h.latestPrice ? `${units}, priced ${formatDate(h.latestPrice.date)}` : `${units}, no price yet`;
  }
  if (i.type === 'physical_metal')
    return `${i.metal === 'gold' ? 'Gold' : 'Silver'} ${i.purity ?? ''}, ${String((i.weightMg ?? 0) / 1000)} g`;
  if (i.type === 'fixed_deposit' && i.maturityDate)
    return `${i.institution ?? INVESTMENT_TYPE_LABEL[i.type]}, matures ${formatDate(i.maturityDate)}`;
  return i.institution ?? INVESTMENT_TYPE_LABEL[i.type];
}

/** One figure in the portfolio card's bottom row. */
function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="truncate text-xs text-muted">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function gainKind(value: number): 'income' | 'expense' | 'balance' {
  return value > 0 ? 'income' : value < 0 ? 'expense' : 'balance';
}

/** Loans given live under Wealth › Lent (December 2026): leave them out of these figures. */
function withoutLoans<T extends { portfolio: Portfolio }>(d: T): T {
  const holdings = d.portfolio.holdings.filter((h) => h.investment.type !== 'loan_given');
  const active = holdings.filter((h) => h.investment.status === 'active');
  const sum = (list: Holding[], f: (h: Holding) => number) => list.reduce((s, h) => s + f(h), 0);
  return {
    ...d,
    portfolio: {
      holdings,
      value: sum(active, (h) => h.value),
      book: sum(active, (h) => h.book),
      unrealized: sum(active, (h) => h.unrealized),
      realized: sum(holdings, (h) => h.realized),
      income: sum(holdings, (h) => h.income),
    },
  };
}

/**
 * Wealth › Investments (MASTER_REQUIREMENTS §11, §12): the portfolio's value and gains, then
 * Holdings or IPOs. Money blocked for an IPO is not an investment yet: it stays in the bank balance
 * and appears only on the IPOs tab, never in the portfolio figures.
 */
export function InvestmentsPanel() {
  const data = useLoad(
    async (s) => ({
      portfolio: await s.investments.portfolio(),
      ipos: await s.ipos.list(),
    }),
    [],
  );
  const [view, setView] = useState<'holdings' | 'ipos'>('holdings');
  const [showClosed, setShowClosed] = useState(false);
  const [showDone, setShowDone] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading investments" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Investments could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { portfolio: p, ipos } = withoutLoans(data.data);
  const active = p.holdings.filter((h) => h.investment.status === 'active');
  const closed = p.holdings.filter((h) => h.investment.status === 'closed');
  const openIpos = ipos.filter(
    (o) => o.status !== 'refund_received' && o.status !== 'listed_holding' && o.status !== 'allotted',
  );
  const doneIpos = ipos.filter((o) => !openIpos.includes(o));

  const ipoRow = (o: (typeof ipos)[number]) => (
    <li key={o.id}>
      <Link to={`/investments/ipo/${String(o.id)}`} className={rowLink}>
        <span className="min-w-0">
          <span className="block truncate font-medium">{o.company}</span>
          <span className="block truncate text-sm text-muted">
            {formatDate(o.applicationDate)} · {o.accountName}
          </span>
        </span>
        <span className="grid justify-items-end gap-1">
          <Badge tone={openIpos.includes(o) ? 'owed' : 'neutral'}>{IPO_LABEL[o.status] ?? o.status}</Badge>
          {blockedAmount(o) > 0 ? (
            <span className="num text-sm text-ink-2">{formatINR(blockedAmount(o))} blocked</span>
          ) : null}
        </span>
      </Link>
    </li>
  );

  return (
    <div className="grid gap-4">
      <section aria-labelledby="portfolio-heading" className={cn(cardClass, 'grid gap-3 p-4')}>
        <h2 id="portfolio-heading" className="text-md">
          Portfolio summary
        </h2>
        <div className="grid gap-0.5">
          <span className="text-sm text-muted">Current value</span>
          <AmountText value={p.value} kind="investment" size="hero" />
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-rule pt-3">
          <Figure label="Invested">
            <AmountText value={p.book} />
          </Figure>
          <Figure label="Unrealised P&L">
            <AmountText value={p.unrealized} kind={gainKind(p.unrealized)} />
          </Figure>
          <Figure label="Realised P&L">
            <AmountText value={p.realized} kind={gainKind(p.realized)} />
          </Figure>
        </dl>
        {p.income !== 0 ? (
          <p className="flex items-baseline justify-between gap-3 text-sm text-ink-2">
            <span>Interest and dividends</span>
            <AmountText value={p.income} kind="income" />
          </p>
        ) : null}
        <p className="text-xs text-muted">
          Gold, silver and other assets count at what you paid. Stocks and funds count at the latest price you
          entered.
        </p>
      </section>

      <SegmentedControl
        label="Show"
        options={[
          { value: 'holdings' as const, label: 'Holdings' },
          {
            value: 'ipos' as const,
            label: openIpos.length > 0 ? `IPOs (${String(openIpos.length)})` : 'IPOs',
          },
        ]}
        value={view}
        onChange={(next) => {
          setView(next);
        }}
      />

      {view === 'holdings' ? (
        <div className="grid gap-3">
          {active.length === 0 ? (
            <EmptyState icon={<TrendingUpIcon />} title="No holdings yet">
              <p>Tap + to add stocks, funds, gold, deposits, PPF, loans you gave or other assets.</p>
            </EmptyState>
          ) : null}
          {GROUPS.map((group) => {
            const rows = active.filter((h) => group.types.includes(h.investment.type));
            if (rows.length === 0) return null;
            return (
              <Card key={group.title} title={group.title}>
                <ul className="divide-y divide-rule">
                  {rows.map((h) => (
                    <li key={h.investment.id}>
                      <Link to={`/investments/${String(h.investment.id)}`} className={rowLink}>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{h.investment.name}</span>
                          <span className="block truncate text-sm text-muted">{meta(h)}</span>
                        </span>
                        <span className="grid justify-items-end">
                          <AmountText value={h.value} kind="investment" />
                          {h.unrealized !== 0 ? (
                            <span
                              className={cn('num text-xs', h.unrealized > 0 ? 'text-income' : 'text-error')}
                            >
                              {h.unrealized > 0 ? '+' : '\u2212'}
                              {formatINR(Math.abs(h.unrealized))}
                            </span>
                          ) : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
          {closed.length > 0 ? (
            <section className="grid gap-1">
              <button
                type="button"
                aria-expanded={showClosed}
                className="flex min-h-[var(--touch)] items-center text-sm font-medium text-muted"
                onClick={() => {
                  setShowClosed((v) => !v);
                }}
              >
                Closed or sold ({closed.length})
              </button>
              {showClosed ? (
                <ul className={cn(cardClass, 'divide-y divide-rule px-4')}>
                  {closed.map((h) => (
                    <li key={h.investment.id}>
                      <Link to={`/investments/${String(h.investment.id)}`} className={rowLink}>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{h.investment.name}</span>
                          <span className="block text-sm text-muted">
                            {INVESTMENT_TYPE_LABEL[h.investment.type]}
                          </span>
                        </span>
                        <span className="text-sm text-muted">Realised {formatINR(h.realized)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3">
          {ipos.length === 0 ? (
            <EmptyState icon={<Rocket />} title="No IPO applications">
              <p>
                Tap + and choose IPO application to record one. The amount stays in your bank, marked as
                blocked.
              </p>
            </EmptyState>
          ) : null}
          {openIpos.length > 0 ? (
            <Card title={`IPO applications (${String(openIpos.length)})`}>
              <ul className="divide-y divide-rule">{openIpos.map(ipoRow)}</ul>
            </Card>
          ) : null}
          {doneIpos.length > 0 ? (
            <section className="grid gap-1">
              <button
                type="button"
                aria-expanded={showDone}
                className="flex min-h-[var(--touch)] items-center text-sm font-medium text-muted"
                onClick={() => {
                  setShowDone((v) => !v);
                }}
              >
                Completed ({doneIpos.length})
              </button>
              {showDone ? (
                <ul className={cn(cardClass, 'divide-y divide-rule px-4')}>{doneIpos.map(ipoRow)}</ul>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
