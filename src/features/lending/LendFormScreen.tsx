import dayjs from 'dayjs';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { cardClass } from '@/components/common/Surface';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { loanPosition } from '@/domain/lending/interest';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import { MoneyFields } from '@/features/loans/MoneyFields';
import { formatDate, todayLocal } from '@/utils/dates';
import { parseTerms, type TermsState } from './lending-format';
import { BorrowerSheet, TermsFields } from './sheets';

type Source = 'account' | 'existing';
const SOURCE_OPTIONS: readonly { value: Source; label: string }[] = [
  { value: 'account', label: 'From an account' },
  { value: 'existing', label: 'Lent earlier' },
];

interface WitnessDraft {
  key: number;
  name: string;
  phone: string;
  address: string;
}

const FORM_ID = 'lend-form';

/** Money you lend to someone: who, how much, from where, the interest terms, due date and witnesses. */
export function LendFormScreen() {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      people: await s.lending.people(),
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
    }),
    [],
  );
  const preset = Number(params.get('person'));
  const [personId, setPersonId] = useState<number | null>(
    Number.isInteger(preset) && preset > 0 ? preset : null,
  );
  const [addingPerson, setAddingPerson] = useState(false);
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState<Source>('account');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [terms, setTerms] = useState<TermsState>({ method: 'none', rate: '', period: 'month', agreed: '' });
  const [due, setDue] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [witnesses, setWitnesses] = useState<WitnessDraft[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const person = data.data.people.find((p) => p.id === personId);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/wealth?tab=lent', { replace: true });
  };

  // The estimate: interest by the due date (or a year from lending when there is none).
  const parsedAmount = parseRupeesToPaise(amount);
  const parsedTerms = parseTerms(terms);
  const horizon = due || dayjs(date).add(1, 'year').format('YYYY-MM-DD');
  const estimate =
    parsedAmount.ok && parsedAmount.paise > 0 && parsedTerms.ok && terms.method !== 'none'
      ? loanPosition(
          {
            method: parsedTerms.terms.method,
            rateBps: parsedTerms.terms.rateBps ?? 0,
            period: parsedTerms.terms.period,
            agreedAmount: parsedTerms.terms.agreedAmount,
          },
          [{ date, kind: 'lend', amount: parsedAmount.paise }],
          horizon,
        )
      : null;

  const updateWitness = (key: number, patch: Partial<WitnessDraft>) => {
    setWitnesses((list) => list.map((w) => (w.key === key ? { ...w, ...patch } : w)));
  };

  const submit = async () => {
    setError(null);
    if (personId === null) {
      setError('Choose who you lent to, or add them.');
      return;
    }
    if (!parsedAmount.ok || parsedAmount.paise === 0) {
      setError('Enter the amount you lent.');
      return;
    }
    if (source === 'account' && (accountId === null || methodId === null)) {
      setError('Choose the account the money went from.');
      return;
    }
    if (!parsedTerms.ok) {
      setError(parsedTerms.error);
      return;
    }
    if (witnesses.some((w) => !w.name.trim() && (w.phone.trim() || w.address.trim()))) {
      setError('Enter each witness’s name, or remove the empty witness.');
      return;
    }
    setBusy(true);
    try {
      const id = await services.lending.lend({
        personId,
        name,
        date,
        amount: parsedAmount.paise,
        funding:
          source === 'account' && accountId !== null && methodId !== null
            ? { funding: 'account', accountId, paymentMethodId: methodId }
            : { funding: 'existing' },
        terms: parsedTerms.terms,
        dueDate: due || null,
        notes,
        witnesses: witnesses.map((w) => ({ name: w.name, phone: w.phone, address: w.address })),
      });
      changed();
      showSnackbar({ text: 'Loan saved' });
      void navigate(`/lent/${String(id)}`, { replace: true });
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'LendingError' || e.name === 'BalanceError')
          ? e.message
          : 'The loan could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <>
      <form
        id={FORM_ID}
        className="grid gap-1 pb-8 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="pb-2 text-sm text-muted">Fields marked * are required.</p>
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <PickerField
          label="Lent to"
          required
          options={data.data.people.map((p) => ({ value: p.id, label: p.name }))}
          value={personId}
          onChange={setPersonId}
        />
        <Button
          variant="text"
          size="compact"
          className="justify-self-start"
          icon={<UserPlus className="size-4" aria-hidden="true" />}
          onClick={() => {
            setAddingPerson(true);
          }}
        >
          Add a person
        </Button>
        <CurrencyField
          label="Amount lent"
          required
          value={amount}
          onValueChange={(t) => {
            setAmount(t);
          }}
        />
        <SegmentedControl
          label="Where the money came from"
          options={SOURCE_OPTIONS}
          value={source}
          onChange={setSource}
        />
        <p className="pb-1 pt-1 text-sm text-muted">
          {source === 'account'
            ? 'The account goes down; what they owe you goes up. Lending is not an expense.'
            : 'Lent before you started using the app: no account changes.'}
        </p>
        {source === 'account' ? (
          <MoneyFields
            accounts={data.data.accounts}
            methods={data.data.methods}
            accountId={accountId}
            methodId={methodId}
            accountLabel="Paid from"
            onAccount={(id, method) => {
              setAccountId(id);
              setMethodId(method);
            }}
            onMethod={setMethodId}
          />
        ) : null}
        <TextField
          label="Date lent"
          type="date"
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
          }}
        />
        <TermsFields value={terms} onChange={setTerms} />
        <TextField
          label="Due date"
          type="date"
          value={due}
          min={date}
          onChange={(e) => {
            setDue(e.target.value);
          }}
        />
        {estimate ? (
          <section aria-label="Estimate" className={`${cardClass} my-2 grid gap-1 p-4`}>
            <span className="text-sm text-muted">
              {due ? `By the due date, ${formatDate(due)}` : `After one year, ${formatDate(horizon)}`}
            </span>
            <span className="text-lg font-medium">{formatINRInline(estimate.receivable)} to come back</span>
            <span className="text-sm text-ink-2">
              {formatINRInline(estimate.lent)} lent + {formatINRInline(estimate.interestEarned)} interest
              {terms.method === 'fixed' ? '' : ', if nothing is repaid before then'}
            </span>
          </section>
        ) : null}
        <TextField
          label="Loan name"
          value={name}
          maxLength={100}
          placeholder={person ? `Loan to ${person.name}` : 'For example: Shop repairs'}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TextAreaField
          label="Notes"
          value={notes}
          maxLength={2000}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
        />

        <div className="grid gap-2 pt-3">
          <span className="text-md">Witnesses</span>
          {witnesses.length === 0 ? (
            <p className="text-sm text-muted">Optional. Add as many as you need.</p>
          ) : null}
          {witnesses.map((w, i) => (
            <fieldset key={w.key} className={`${cardClass} grid gap-1 p-4`}>
              <div className="flex items-center justify-between">
                <legend className="float-left font-medium">Witness {i + 1}</legend>
                <IconButton
                  label={`Remove witness ${String(i + 1)}`}
                  onClick={() => {
                    setWitnesses((list) => list.filter((x) => x.key !== w.key));
                  }}
                >
                  <Trash2 className="size-5" aria-hidden="true" />
                </IconButton>
              </div>
              <TextField
                label="Name"
                required
                value={w.name}
                maxLength={60}
                onChange={(e) => {
                  updateWitness(w.key, { name: e.target.value });
                }}
              />
              <TextField
                label="Phone number"
                type="tel"
                inputMode="tel"
                value={w.phone}
                maxLength={30}
                onChange={(e) => {
                  updateWitness(w.key, { phone: e.target.value });
                }}
              />
              <TextAreaField
                label="Address"
                value={w.address}
                maxLength={300}
                rows={2}
                onChange={(e) => {
                  updateWitness(w.key, { address: e.target.value });
                }}
              />
            </fieldset>
          ))}
          <Button
            variant="secondary"
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => {
              setWitnesses((list) => [...list, { key: nextKey, name: '', phone: '', address: '' }]);
              setNextKey((k) => k + 1);
            }}
          >
            Add a witness
          </Button>
          <p className="text-sm text-muted">
            After saving, add documents (collateral, security deposit, agreement) and ID proofs on the loan
            page.
          </p>
        </div>

        <FormActionBar>
          <Button variant="secondary" onClick={leave} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={busy} loadingLabel="Saving">
            Save loan
          </Button>
        </FormActionBar>
      </form>

      {addingPerson ? (
        <BorrowerSheet
          open
          borrower={null}
          onClose={() => {
            setAddingPerson(false);
          }}
          onSaved={(id) => {
            setAddingPerson(false);
            setPersonId(id);
            changed();
          }}
        />
      ) : null}
    </>
  );
}
