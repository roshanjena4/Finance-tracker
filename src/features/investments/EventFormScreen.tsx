import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { actionVerb } from '@/components/finance/labels';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import {
  ACTIONS_BY_TYPE,
  INVESTMENT_ACTIONS,
  formatUnits,
  hasUnits,
  movesAccount,
  needsCategory,
  parseUnits,
} from '@/domain/investments/types';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import { todayLocal } from '@/utils/dates';

/** One event on an investment: buy more, sell, interest, dividend, withdrawal, repayment, charge. */
export function EventFormScreen() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const investmentId = Number(id);
  const action = INVESTMENT_ACTIONS.find((a) => a === params.get('action'));
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      holding: await s.investments.holding(investmentId),
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
      categories: await s.categories.tree(),
    }),
    [investmentId],
  );
  const [amount, setAmount] = useState('');
  const [units, setUnits] = useState('');
  const [gain, setGain] = useState('');
  const [isLoss, setIsLoss] = useState<'profit' | 'loss'>('profit');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const { holding: h, accounts: allAccounts, methods: allMethods, categories } = data.data;
  if (!action || !ACTIONS_BY_TYPE[h.investment.type].includes(action)) {
    return (
      <ErrorState
        title="That doesn’t apply here"
        message="Go back and choose an action from the investment."
      />
    );
  }
  const type = h.investment.type;
  if (type === 'loan_given') return <Navigate to={`/lent/${String(investmentId)}`} replace />;
  const withUnits = hasUnits(type) && (action === 'buy' || action === 'sell');
  const parsedUnits = parseUnits(units);
  const sellsAll =
    action === 'sell' && (!hasUnits(type) || (parsedUnits !== null && parsedUnits === h.unitsMilli));
  const askGain = action === 'sell' && hasUnits(type) && !sellsAll;
  const accounts = allAccounts.filter((a) => a.isActive && a.kind !== 'credit_card');
  const account = accounts.find((a) => a.id === accountId);
  const methods = allMethods.filter(
    (m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)),
  );
  const categoryKind = needsCategory(action);
  const categoryOptions = categories
    .filter((c) => c.kind === categoryKind && c.isEnabled)
    .flatMap((c) => [
      { value: c.id, label: c.name },
      ...c.children.filter((x) => x.isEnabled).map((x) => ({ value: x.id, label: x.name, indent: true })),
    ]);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate(`/investments/${String(investmentId)}`, { replace: true });
  };

  const submit = async () => {
    setError(null);
    const parsed = parseRupeesToPaise(amount);
    if (!parsed.ok || parsed.paise === 0) {
      setError('Enter the amount.');
      return;
    }
    if (withUnits && parsedUnits === null) {
      setError('Enter the number of units.');
      return;
    }
    if (movesAccount(action) && (accountId === null || methodId === null)) {
      setError('Choose the account and how the money moved.');
      return;
    }
    if (categoryKind && categoryId === null) {
      setError('Choose a category.');
      return;
    }
    let gainPaise: number | null = null;
    if (askGain) {
      const g = parseRupeesToPaise(gain || '0');
      if (!g.ok) {
        setError('Enter the profit or loss in rupees.');
        return;
      }
      gainPaise = isLoss === 'loss' ? -g.paise : g.paise;
    }
    setBusy(true);
    try {
      await services.investments.record(investmentId, {
        action,
        date,
        amount: parsed.paise,
        ...(accountId !== null ? { accountId } : {}),
        ...(methodId !== null ? { paymentMethodId: methodId } : {}),
        ...(categoryId !== null ? { categoryId } : {}),
        ...(withUnits ? { unitsMilli: parsedUnits } : {}),
        ...(gainPaise !== null ? { gain: gainPaise } : {}),
        description,
      });
      changed();
      showSnackbar({ text: 'Saved' });
      leave();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'InvestmentError' || e.name === 'BalanceError')
          ? e.message
          : 'It could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1 pb-8 pt-2">
      <h2 className="text-md">
        {actionVerb(action, type)}: {h.investment.name}
      </h2>
      <p className="pb-2 text-sm text-muted">
        {hasUnits(type)
          ? `You hold ${formatUnits(h.unitsMilli)} units costing ${formatINR(h.book)}.`
          : `It holds ${formatINR(h.book)}.`}
      </p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {withUnits ? (
        <TextField
          label={action === 'sell' ? 'Units sold' : 'Units bought'}
          required
          inputMode="decimal"
          value={units}
          onChange={(e) => {
            setUnits(e.target.value);
          }}
        />
      ) : null}
      <CurrencyField
        label={
          action === 'sell'
            ? 'Amount received'
            : action === 'charge'
              ? 'Charges paid'
              : action === 'buy'
                ? 'Amount paid'
                : 'Amount'
        }
        required
        value={amount}
        onValueChange={(t) => {
          setAmount(t);
        }}
        help={
          action === 'withdraw'
            ? `Up to ${formatINR(h.book)}.`
            : action === 'buy' && hasUnits(type)
              ? 'Including brokerage and charges.'
              : undefined
        }
      />
      {askGain ? (
        <div className="grid gap-1 rounded-inner bg-paper-3 p-3">
          <SegmentedControl
            label="Profit or loss"
            options={[
              { value: 'profit' as const, label: 'Profit' },
              { value: 'loss' as const, label: 'Loss' },
            ]}
            value={isLoss}
            onChange={(v) => {
              setIsLoss(v);
            }}
          />
          <CurrencyField
            label={isLoss === 'loss' ? 'Loss on this sale' : 'Profit on this sale'}
            required
            value={gain}
            onValueChange={(t) => {
              setGain(t);
            }}
            help="From your broker’s contract note or statement."
          />
        </div>
      ) : null}
      {action === 'sell' && sellsAll ? (
        <p className="text-sm text-muted">
          Selling everything: the profit or loss is worked out from what it cost ({formatINR(h.book)}).
        </p>
      ) : null}
      {movesAccount(action) && accounts.length === 0 ? (
        <Banner tone="info">Add a bank or cash account first, from the Accounts tab.</Banner>
      ) : null}
      {movesAccount(action) && accounts.length > 0 ? (
        <>
          <PickerField
            label={action === 'buy' || action === 'charge' ? 'Paid from' : 'Into account'}
            required
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            value={accountId}
            onChange={setAccountId}
          />
          <PickerField
            label="Payment method"
            required
            options={methods.map((m) => ({ value: m.id, label: m.name }))}
            value={methodId}
            onChange={setMethodId}
          />
        </>
      ) : null}
      {categoryKind ? (
        <PickerField
          label="Category"
          required
          options={categoryOptions}
          value={categoryId}
          onChange={setCategoryId}
        />
      ) : null}
      <TextField
        label="Date"
        type="date"
        required
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
        }}
      />
      <TextField
        label="Description"
        value={description}
        maxLength={200}
        onChange={(e) => {
          setDescription(e.target.value);
        }}
      />
      <FormActionBar>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            if (location.key !== 'default') void navigate(-1);
            else void navigate(`/investments/${String(investmentId)}`, { replace: true });
          }}
        >
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          Save
        </Button>
      </FormActionBar>
    </div>
  );
}
