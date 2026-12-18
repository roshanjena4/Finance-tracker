import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { TextField } from '@/components/forms/TextField';
import { parseRupeesToPaise } from '@/domain/money/money';
import { todayLocal } from '@/utils/dates';
import { MoneyFields } from './MoneyFields';

/** Money borrowed: who lent it, how much, into which account. */
export function LoanFormScreen() {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({ accounts: await s.accounts.list(), methods: await s.methods.list() }),
    [],
  );
  const [lender, setLender] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [rate, setRate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/accounts?kind=loan', { replace: true });
  };

  const submit = async () => {
    setError(null);
    const parsed = parseRupeesToPaise(amount);
    const ratePercent = rate.trim() === '' ? null : Number(rate);
    if (!lender.trim()) {
      setError('Enter who lent the money.');
      return;
    }
    if (!parsed.ok || parsed.paise === 0) {
      setError('Enter the amount borrowed.');
      return;
    }
    if (accountId === null || methodId === null) {
      setError('Choose the account the money went into.');
      return;
    }
    if (ratePercent !== null && (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100)) {
      setError('Enter an interest rate from 0 to 100%, or leave it empty.');
      return;
    }
    setBusy(true);
    try {
      const id = await services.loans.create({
        lender,
        amount: parsed.paise,
        accountId,
        paymentMethodId: methodId,
        borrowedOn: date,
        interestRateBps: ratePercent === null ? null : Math.round(ratePercent * 100),
        dueDate: dueDate || null,
        description,
      });
      changed();
      showSnackbar({ text: 'Loan saved' });
      void navigate(`/loans/${String(id)}`, { replace: true });
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'LoanError' || e.name === 'BalanceError')
          ? e.message
          : 'The loan could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1 pb-8 pt-2">
      <p className="pb-2 text-sm text-muted">Fields marked * are required.</p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <TextField
        label="Lent by"
        required
        value={lender}
        maxLength={100}
        placeholder="A bank or a person"
        onChange={(e) => {
          setLender(e.target.value);
        }}
      />
      <CurrencyField
        label="Amount borrowed"
        required
        value={amount}
        onValueChange={(t) => {
          setAmount(t);
        }}
      />
      <MoneyFields
        accounts={data.data.accounts}
        methods={data.data.methods}
        accountId={accountId}
        methodId={methodId}
        accountLabel="Received into"
        onAccount={(id, method) => {
          setAccountId(id);
          setMethodId(method);
        }}
        onMethod={setMethodId}
      />
      <TextField
        label="Date borrowed"
        type="date"
        required
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
        }}
      />
      <TextField
        label="Interest rate"
        inputMode="decimal"
        suffix="% a year"
        value={rate}
        maxLength={6}
        onChange={(e) => {
          setRate(e.target.value.replace(/[^\d.]/g, ''));
        }}
      />
      <TextField
        label="Due date"
        type="date"
        value={dueDate}
        min={date}
        onChange={(e) => {
          setDueDate(e.target.value);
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
      <p className="py-2 text-sm text-muted">
        Borrowed money is not income: your account goes up and so does what you owe. Repayments are not
        expenses; the interest you pay is.
      </p>
      <FormActionBar>
        <Button variant="secondary" onClick={leave} disabled={busy}>
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          Save loan
        </Button>
      </FormActionBar>
    </div>
  );
}
