import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CHARGE_LABEL } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { TransactionList } from '@/features/transactions/TransactionList';
import type { CategoryNode } from '@/services/category-service';
import type { ReviewInput } from '@/services/credit-card-service';
import { formatDate, todayLocal } from '@/utils/dates';

interface ChargeRow {
  key: number;
  chargeKind: ReviewInput['charges'][number]['chargeKind'];
  amount: string;
  categoryId: number | null;
}
const CHARGE_OPTIONS = (['annual_fee', 'interest', 'late_fee', 'gst', 'other'] as const).map((k) => ({
  value: k,
  label: CHARGE_LABEL[k],
}));

function expenseOptions(tree: CategoryNode[]) {
  return tree
    .filter((c) => c.kind === 'expense' && c.isEnabled)
    .flatMap((c) => [
      { value: c.id, label: c.name },
      ...c.children.filter((x) => x.isEnabled).map((x) => ({ value: x.id, label: x.name, indent: true })),
    ]);
}

/** One statement: its figures, what is on it, and the review against the bank's statement. */
export function StatementScreen() {
  const { statementId } = useParams();
  const id = Number(statementId);
  const today = todayLocal();
  const data = useLoad(
    async (s) => ({
      detail: await s.cards.statementDetail(id, today),
      tree: await s.categories.tree('expense'),
    }),
    [id, today],
  );

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading the statement" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This statement could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { detail, tree } = data.data;
  const { figures: f, installments, card } = detail;
  const s = f.statement;
  const figureRows: [string, ReactNode][] = [
    ['Paid since the statement', <AmountText key="p" value={f.paid} kind="transfer" />],
    ['Still due', <AmountText key="r" value={f.remaining} kind="owed" />],
    [
      f.minimumIsEstimate ? 'Minimum due (estimate)' : 'Minimum due',
      <AmountText key="m" value={f.minimumDue} kind="owed" />,
    ],
  ];
  if (f.emiDue > 0)
    figureRows.push(['EMI on this statement', <AmountText key="e" value={f.emiDue} kind="owed" />]);

  return (
    <div className="grid gap-6 pb-8">
      <header className="grid gap-1 pt-2">
        <p className="text-sm text-muted">
          {card.name}, {formatDate(s.periodStart)} to {formatDate(s.periodEnd)}
        </p>
        <AmountText value={f.totalDue} kind="owed" size="figure" />
        <p className="text-sm text-muted">Total due by {formatDate(s.dueDate)}</p>
        <div className="flex gap-2 pt-1">
          {s.reviewedAt ? <Badge tone="done">Reviewed</Badge> : <Badge tone="owed">To review</Badge>}
          {f.overdue ? <Badge tone="error">Overdue</Badge> : null}
        </div>
      </header>

      <dl className="divide-y divide-rule">
        {figureRows.map(([term, value]) => (
          <div key={term} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
            <dt className="text-ink-2">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {installments.length > 0 ? (
        <section aria-labelledby="emi-heading" className="grid gap-1">
          <h2 id="emi-heading" className="text-md">
            EMI instalments
          </h2>
          <ul className="divide-y divide-rule text-sm">
            {installments.map((i) => (
              <li key={i.id} className="flex min-h-[var(--row-1)] items-center justify-between gap-3 py-2">
                <span>
                  {i.planDescription}, {String(i.number)}
                  <span className="block text-muted">
                    Principal {formatINR(i.principal)}, interest {formatINR(i.interest)}, GST{' '}
                    {formatINR(i.gst)}
                  </span>
                </span>
                {i.chargeTransactionId !== null ? <Badge tone="done">Interest recorded</Badge> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {s.reviewedAt === null ? (
        <ReviewForm
          statementId={id}
          totalDue={f.totalDue}
          estimate={f.minimumDue}
          needsEmiCategory={installments.some(
            (i) => i.chargeTransactionId === null && i.interest + i.gst > 0,
          )}
          categories={expenseOptions(tree)}
        />
      ) : null}

      <section aria-labelledby="txn-heading" className="grid gap-2">
        <h2 id="txn-heading" className="text-md">
          On this statement
        </h2>
        <TransactionList
          filter={{ accountId: card.id, from: s.periodStart, to: s.periodEnd }}
          emptyTitle="Nothing on this statement"
          emptyText="No spends or charges were recorded in this period."
        />
      </section>
    </div>
  );
}

function ReviewForm({
  statementId,
  totalDue,
  estimate,
  needsEmiCategory,
  categories,
}: {
  statementId: number;
  totalDue: number;
  estimate: number;
  needsEmiCategory: boolean;
  categories: { value: number; label: string; indent?: boolean }[];
}) {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const [minimum, setMinimum] = useState('');
  const [minimumError, setMinimumError] = useState<string | undefined>(undefined);
  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [emiCategory, setEmiCategory] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const extra = charges.reduce((sum, c) => {
    const p = parseRupeesToPaise(c.amount);
    return sum + (p.ok ? p.paise : 0);
  }, 0);

  const submit = () => {
    setError(null);
    const min = parseRupeesToPaise(minimum);
    if (!min.ok) {
      setMinimumError('Enter the minimum due from the bank’s statement.');
      return;
    }
    const parsed: ReviewInput['charges'] = [];
    for (const c of charges) {
      const amount = parseRupeesToPaise(c.amount);
      if (!amount.ok || amount.paise === 0 || c.categoryId === null) {
        setError('Complete each charge: kind, amount and category.');
        return;
      }
      parsed.push({ chargeKind: c.chargeKind, amount: amount.paise, categoryId: c.categoryId });
    }
    if (needsEmiCategory && emiCategory === null) {
      setError('Choose a category for the EMI interest.');
      return;
    }
    setBusy(true);
    services.cards
      .reviewStatement(
        statementId,
        {
          minimumDue: min.paise,
          charges: parsed,
          ...(emiCategory !== null ? { emiCategoryId: emiCategory } : {}),
        },
        todayLocal(),
      )
      .then(() => {
        changed();
        showSnackbar({ text: 'Statement reviewed' });
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error &&
            (e.name === 'CardError' || e.name === 'TransactionError' || e.name === 'BalanceError')
            ? e.message
            : 'The review could not be saved.',
        );
        setBusy(false);
      });
  };

  return (
    <section aria-labelledby="review-heading" className="grid gap-3 rounded-card bg-paper-2 p-4">
      <h2 id="review-heading" className="text-md">
        Review against your bank’s statement
      </h2>
      <p className="text-sm text-ink-2">
        Add any fee or interest your bank charged that you haven’t recorded, then enter the minimum due it
        shows. Everything is saved together.
      </p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {charges.map((c, index) => (
        <div key={c.key} className="grid gap-1 border-t border-rule pt-2">
          <div className="flex items-start gap-2">
            <div className="grid flex-1 gap-1">
              <PickerField
                label="Charge"
                required
                searchable={false}
                options={CHARGE_OPTIONS}
                value={c.chargeKind}
                onChange={(v) => {
                  setCharges((rows) => rows.map((r, i) => (i === index ? { ...r, chargeKind: v } : r)));
                }}
              />
              <CurrencyField
                label="Amount"
                required
                value={c.amount}
                onValueChange={(text) => {
                  setCharges((rows) => rows.map((r, i) => (i === index ? { ...r, amount: text } : r)));
                }}
              />
              <PickerField
                label="Category"
                required
                options={categories}
                value={c.categoryId}
                onChange={(v) => {
                  setCharges((rows) => rows.map((r, i) => (i === index ? { ...r, categoryId: v } : r)));
                }}
              />
            </div>
            <IconButton
              label="Remove this charge"
              className="mt-6"
              onClick={() => {
                setCharges((rows) => rows.filter((_, i) => i !== index));
              }}
            >
              <Trash2 className="size-5" aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      ))}
      <Button
        variant="text"
        size="compact"
        className="justify-self-start"
        icon={<Plus className="size-4" aria-hidden="true" />}
        onClick={() => {
          setCharges((rows) => [
            ...rows,
            { key: Date.now(), chargeKind: 'interest', amount: '', categoryId: null },
          ]);
        }}
      >
        Add a charge from the statement
      </Button>
      {needsEmiCategory ? (
        <PickerField
          label="Category for EMI interest"
          required
          options={categories}
          value={emiCategory}
          onChange={setEmiCategory}
          help="Interest and GST from your EMI plan are recorded with this statement."
        />
      ) : null}
      <CurrencyField
        label="Minimum due (from the bank’s statement)"
        required
        value={minimum}
        error={minimumError}
        onValueChange={(text) => {
          setMinimum(text);
          setMinimumError(undefined);
        }}
        help={`Total after charges: ${formatINR(totalDue + extra)}. Our estimate was ${formatINR(estimate)}.`}
      />
      <Button loading={busy} loadingLabel="Saving" onClick={submit}>
        Confirm statement
      </Button>
    </section>
  );
}
