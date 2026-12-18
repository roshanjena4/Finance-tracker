import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { parseRupeesToPaise } from '@/domain/money/money';
import { todayLocal } from '@/utils/dates';

/** A new IPO application. Nothing is posted: the amount stays in the bank, shown as blocked. */
export function IpoFormScreen() {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const data = useLoad(async (s) => s.accounts.list(), []);
  const [company, setCompany] = useState('');
  const [ipoName, setIpoName] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [mandate, setMandate] = useState('');
  const [blocked, setBlocked] = useState<'yes' | 'no'>('yes');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const banks = data.data.filter((a) => a.isActive && a.kind === 'bank');

  const submit = async () => {
    setError(null);
    if (!company.trim()) {
      setError('Enter the company name.');
      return;
    }
    const parsed = parseRupeesToPaise(amount);
    if (!parsed.ok || parsed.paise === 0) {
      setError('Enter the amount applied for.');
      return;
    }
    if (accountId === null) {
      setError('Choose the bank account the amount is blocked in.');
      return;
    }
    setBusy(true);
    try {
      const id = await services.ipos.apply({
        company,
        ipoName,
        applicationDate: date,
        accountId,
        appliedAmount: parsed.paise,
        mandateReference: mandate,
        blocked: blocked === 'yes',
        notes,
      });
      changed();
      showSnackbar({ text: 'IPO application saved' });
      void navigate(`/investments/ipo/${String(id)}`, { replace: location.key === 'default' });
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'IpoError' || e.name === 'BalanceError')
          ? e.message
          : 'It could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1 pb-8 pt-2">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <TextField
        label="Company"
        required
        value={company}
        maxLength={100}
        onChange={(e) => {
          setCompany(e.target.value);
        }}
      />
      <TextField
        label="IPO name"
        value={ipoName}
        maxLength={100}
        onChange={(e) => {
          setIpoName(e.target.value);
        }}
      />
      <CurrencyField
        label="Amount applied for"
        required
        value={amount}
        onValueChange={(t) => {
          setAmount(t);
        }}
      />
      {banks.length === 0 ? (
        <Banner tone="info">Add a bank account first: the amount is blocked in a bank account.</Banner>
      ) : (
        <PickerField
          label="Blocked in"
          required
          options={banks.map((a) => ({ value: a.id, label: a.name }))}
          value={accountId}
          onChange={setAccountId}
        />
      )}
      <TextField
        label="Application date"
        type="date"
        required
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
        }}
      />
      <SegmentedControl
        label="Has the bank blocked the amount?"
        options={[
          { value: 'yes' as const, label: 'Yes, blocked' },
          { value: 'no' as const, label: 'Not yet' },
        ]}
        value={blocked}
        onChange={(v) => {
          setBlocked(v);
        }}
      />
      <TextField
        label="UPI mandate reference"
        value={mandate}
        maxLength={100}
        onChange={(e) => {
          setMandate(e.target.value);
        }}
      />
      <TextField
        label="Notes"
        value={notes}
        maxLength={500}
        onChange={(e) => {
          setNotes(e.target.value);
        }}
      />
      <p className="py-2 text-sm text-muted">
        The amount stays in your bank balance and net worth, marked as blocked, until shares are allotted.
      </p>
      <FormActionBar>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            if (location.key !== 'default') void navigate(-1);
            else void navigate('/investments', { replace: true });
          }}
        >
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          Save application
        </Button>
      </FormActionBar>
    </div>
  );
}
