import { TrendingUp } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { AddFab } from '@/components/layout/AddFab';
import { IPO_LABEL } from '@/components/finance/labels';
import { formatUnits, type InvestmentType } from '@/domain/investments/types';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { Holding } from '@/services/investment-service';
import { blockedAmount } from '@/services/ipo-service';
import type { PersonOwed } from '@/services/people-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';

const GROUPS: { title: string; types: InvestmentType[] }[] = [
  { title: 'Stocks and mutual funds', types: ['stock', 'mutual_fund'] },
  { title: 'Gold and silver', types: ['physical_metal'] },
  { title: 'Deposits', types: ['fixed_deposit', 'recurring_deposit'] },
  { title: 'PPF and EPF', types: ['ppf', 'epf'] },
  { title: 'Loans given', types: ['loan_given'] },
  { title: 'Other assets', types: ['other_asset'] },
];

const ADD_TYPES: InvestmentType[] = [
  'stock',
  'mutual_fund',
  'physical_metal',
  'fixed_deposit',
  'recurring_deposit',
  'ppf',
  'epf',
  'loan_given',
  'other_asset',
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
  if (i.type === 'loan_given')
    return `${i.personName ?? ''}${i.expectedRepaymentDate ? `, due ${formatDate(i.expectedRepaymentDate)}` : ''}`;
  if (i.type === 'fixed_deposit' && i.maturityDate)
    return `${i.institution ?? INVESTMENT_TYPE_LABEL[i.type]}, matures ${formatDate(i.maturityDate)}`;
  return i.institution ?? INVESTMENT_TYPE_LABEL[i.type];
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
      <dt className="text-ink-2">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The Investments tab (MASTER_REQUIREMENTS §11, §12). */
export function InvestmentsScreen() {
  const data = useLoad(
    async (s) => ({
      portfolio: await s.investments.portfolio(),
      ipos: await s.ipos.list(),
      owed: await s.people.owed(),
    }),
    [],
  );
  const [adding, setAdding] = useState(false);
  const [settling, setSettling] = useState<PersonOwed | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const { changed } = useFinance();
  const showSnackbar = useSnackbar();

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading investments" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Investments could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { portfolio: p, ipos, owed } = data.data;
  const active = p.holdings.filter((h) => h.investment.status === 'active');
  const closed = p.holdings.filter((h) => h.investment.status === 'closed');
  const openIpos = ipos.filter(
    (o) => o.status !== 'refund_received' && o.status !== 'listed_holding' && o.status !== 'allotted',
  );
  const owing = owed.filter((o) => o.shared > 0);

  return (
    <div className="grid gap-6 pb-24">
      <header className="grid gap-1 pt-2">
        <p className="text-sm text-muted">Investments and assets</p>
        <AmountText value={p.value} kind="investment" size="figure" />
        <dl className="divide-y divide-rule">
          <Figure label="Cost of what you hold">
            <AmountText value={p.book} />
          </Figure>
          <Figure label="Unrealised gain or loss (stocks and funds)">
            <AmountText value={p.unrealized} kind={p.unrealized >= 0 ? 'income' : 'expense'} />
          </Figure>
          <Figure label="Realised gain or loss">
            <AmountText value={p.realized} kind={p.realized >= 0 ? 'income' : 'expense'} />
          </Figure>
          <Figure label="Interest and dividends">
            <AmountText value={p.income} kind="income" />
          </Figure>
        </dl>
        <p className="text-xs text-muted">
          Gold, silver and other assets count at what you paid. Stocks and funds count at the latest price you
          entered.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        <Link
          to="/investments/ipo/new"
          className="inline-flex min-h-[var(--control-h)] items-center gap-2 rounded-pill bg-paper-3 px-6 font-semibold hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Record an IPO application
        </Link>
      </div>

      {active.length === 0 && ipos.length === 0 ? (
        <EmptyState icon={<TrendingUp />} title="No investments yet">
          <p>
            Add a holding you bought or already own: stocks, funds, gold, deposits, PPF, loans you gave, or
            other assets.
          </p>
        </EmptyState>
      ) : null}

      {GROUPS.map((group) => {
        const rows = active.filter((h) => group.types.includes(h.investment.type));
        if (rows.length === 0) return null;
        return (
          <section key={group.title} aria-label={group.title} className="grid gap-1">
            <h2 className="text-md">{group.title}</h2>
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
                        <span className={cn('num text-xs', h.unrealized > 0 ? 'text-income' : 'text-error')}>
                          {h.unrealized > 0 ? '+' : '\u2212'}
                          {formatINR(Math.abs(h.unrealized))}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {openIpos.length > 0 ? (
        <section aria-labelledby="ipo-heading" className="grid gap-1">
          <h2 id="ipo-heading" className="text-md">
            IPO applications
          </h2>
          <ul className="divide-y divide-rule">
            {openIpos.map((o) => (
              <li key={o.id}>
                <Link to={`/investments/ipo/${String(o.id)}`} className={rowLink}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.company}</span>
                    <span className="block truncate text-sm text-muted">
                      {formatDate(o.applicationDate)}, {o.accountName}
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-1">
                    <Badge tone="owed">{IPO_LABEL[o.status] ?? o.status}</Badge>
                    {blockedAmount(o) > 0 ? (
                      <span className="num text-xs text-muted">{formatINR(blockedAmount(o))} blocked</span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {owing.length > 0 ? (
        <section aria-labelledby="owed-heading" className="grid gap-1">
          <h2 id="owed-heading" className="text-md">
            Owed to you from shared expenses
          </h2>
          <ul className="divide-y divide-rule">
            {owing.map((o) => (
              <li key={o.personId} className="flex min-h-[var(--row-2)] items-center justify-between gap-3">
                <span>
                  <span className="block font-medium">{o.name}</span>
                  <AmountText value={o.shared} kind="owed" />
                </span>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => {
                    setSettling(o);
                  }}
                >
                  Record payment
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
            <ul className="divide-y divide-rule">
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

      <AddFab
        label="Add investment"
        onClick={() => {
          setAdding(true);
        }}
      />
      <BottomSheet
        open={adding}
        title="What are you adding?"
        onClose={() => {
          setAdding(false);
        }}
      >
        <ul className="divide-y divide-rule">
          {ADD_TYPES.map((t) => (
            <li key={t}>
              <Link
                to={`/investments/new?type=${t}`}
                className="flex min-h-[var(--row-1)] items-center rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
              >
                {INVESTMENT_TYPE_LABEL[t]}
              </Link>
            </li>
          ))}
          <li>
            <Link
              to="/investments/ipo/new"
              className="flex min-h-[var(--row-1)] items-center rounded-inner px-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
            >
              IPO application
            </Link>
          </li>
        </ul>
      </BottomSheet>

      {settling ? (
        <SettleSheet
          person={settling}
          onClose={() => {
            setSettling(null);
          }}
          onSaved={() => {
            setSettling(null);
            changed();
            showSnackbar({ text: 'Payment recorded' });
          }}
        />
      ) : null}
    </div>
  );
}

function SettleSheet({
  person,
  onClose,
  onSaved,
}: {
  person: PersonOwed;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const ref = useLoad(
    async (s) => ({ accounts: await s.accounts.list(), methods: await s.methods.list() }),
    [],
  );
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const accounts =
    ref.status === 'ready' ? ref.data.accounts.filter((a) => a.isActive && a.kind !== 'credit_card') : [];
  const account = accounts.find((a) => a.id === accountId);
  const methods =
    ref.status === 'ready'
      ? ref.data.methods.filter((m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)))
      : [];

  return (
    <BottomSheet open title={`${person.name} paid you back`} onClose={onClose}>
      <div className="grid gap-1">
        <p className="pb-2 text-sm text-ink-2">They owe {formatINR(person.shared)} from shared expenses.</p>
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <CurrencyField
          label="Amount received"
          required
          value={amount}
          onValueChange={(t) => {
            setAmount(t);
          }}
        />
        <PickerField
          label="Into account"
          required
          options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          value={accountId}
          onChange={setAccountId}
        />
        <PickerField
          label="How they paid"
          required
          options={methods.map((m) => ({ value: m.id, label: m.name }))}
          value={methodId}
          onChange={setMethodId}
        />
        <TextField
          label="Date"
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <Button
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const parsed = parseRupeesToPaise(amount);
            if (!parsed.ok || parsed.paise === 0 || accountId === null || methodId === null) {
              setError('Enter the amount, the account and how they paid.');
              return;
            }
            setBusy(true);
            services.people
              .settle({
                personId: person.personId,
                date,
                amount: parsed.paise,
                accountId,
                paymentMethodId: methodId,
              })
              .then(onSaved)
              .catch((e: unknown) => {
                setError(
                  e instanceof Error && e.name === 'PeopleError' ? e.message : 'It could not be saved.',
                );
                setBusy(false);
              });
          }}
        >
          Save
        </Button>
      </div>
    </BottomSheet>
  );
}
