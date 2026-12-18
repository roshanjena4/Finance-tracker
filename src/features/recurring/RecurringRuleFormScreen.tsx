import { useId, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField, type PickerOption } from '@/components/forms/PickerField';
import { Stepper } from '@/components/forms/Stepper';
import { TextField } from '@/components/forms/TextField';
import { groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import { describeSchedule, MAX_EVERY, type Frequency } from '@/domain/recurring/schedule';
import { accountKindsFor, categoryKindFor, methodFitsAccount } from '@/domain/transactions/types';
import type { RecurringRuleRecord, RecurringType } from '@/services/recurring-service';
import { todayLocal } from '@/utils/dates';
import { useReferenceData } from '@/features/transactions/use-reference-data';
import { RECURRING_TYPE_LABEL } from './labels';
import { MissingAccounts } from './MissingAccounts';

const TYPES: RecurringType[] = ['expense', 'income', 'transfer', 'card_payment'];
const UNITS: { value: Frequency; label: string }[] = [
  { value: 'daily', label: 'Days' },
  { value: 'weekly', label: 'Weeks' },
  { value: 'monthly', label: 'Months' },
  { value: 'yearly', label: 'Years' },
];

function paiseToText(paise: number): string {
  const rupees = groupIndian(String(Math.trunc(paise / 100)));
  return paise % 100 === 0 ? rupees : `${rupees}.${String(paise % 100).padStart(2, '0')}`;
}

export function RecurringRuleFormScreen() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const reference = useReferenceData();
  const existing = useLoad(async (s) => (editId !== null ? s.recurring.get(editId) : null), [editId]);
  if (reference.status === 'loading' || existing.status === 'loading')
    return <SkeletonRows count={4} label="Loading the form" />;
  if (reference.status === 'error' || existing.status === 'error')
    return (
      <ErrorState
        title="This form could not open"
        message="Your data is safe. Try again."
        onRetry={reference.retry}
      />
    );
  if (editId !== null && !existing.data)
    return <ErrorState title="This rule no longer exists" message="It may have been deleted." />;
  return <RuleForm reference={reference.data} existing={existing.data?.rule ?? null} />;
}

type Reference = Extract<ReturnType<typeof useReferenceData>, { status: 'ready' }>['data'];

function RuleForm({ reference, existing }: { reference: Reference; existing: RecurringRuleRecord | null }) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const [type, setType] = useState<RecurringType>(existing?.type ?? 'expense');
  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? paiseToText(existing.amount) : '');
  const [accountId, setAccountId] = useState<number | null>(existing?.accountId ?? null);
  const [toAccountId, setToAccountId] = useState<number | null>(existing?.toAccountId ?? null);
  const [categoryId, setCategoryId] = useState<number | null>(existing?.categoryId ?? null);
  const [methodId, setMethodId] = useState<number | null>(existing?.paymentMethodId ?? null);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [every, setEvery] = useState(String(existing?.every ?? 1));
  const unitId = useId();
  const [startDate, setStartDate] = useState(existing?.startDate ?? todayLocal());
  const [hasEnd, setHasEnd] = useState(existing?.endDate != null);
  const [endDate, setEndDate] = useState(existing?.endDate ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accountById = new Map(reference.accounts.map((a) => [a.id, a]));
  const selected = accountId !== null ? accountById.get(accountId) : undefined;
  const usable = (role: 'account' | 'to') =>
    reference.accounts
      .filter(
        (a) =>
          (a.isActive || a.id === existing?.accountId || a.id === existing?.toAccountId) &&
          accountKindsFor(type, role).includes(a.kind),
      )
      .map((a) => ({ value: a.id, label: a.name }));
  const accountOptions = usable('account');
  const toOptions = usable('to').filter((o) => o.value !== accountId);
  const methodOptions: PickerOption<number>[] = reference.methods
    .filter(
      (m) =>
        (m.isEnabled || m.id === existing?.paymentMethodId) &&
        (!selected || methodFitsAccount(m.kind, selected.kind)),
    )
    .map((m) => ({ value: m.id, label: m.name }));
  const kind = categoryKindFor(type);
  const categoryOptions: PickerOption<number>[] = reference.categories
    .filter((c) => c.kind === kind)
    .flatMap((c) => [c, ...c.children])
    .filter((c) => c.isEnabled || c.id === existing?.categoryId)
    .map((c) => ({
      value: c.id,
      label: c.name,
      indent: c.parentId !== null,
      icon: <CategoryGlyph icon={c.icon} color={c.color} />,
    }));

  // Keep the payment method valid for the chosen account.
  const pickAccount = (id: number) => {
    setAccountId(id);
    const account = accountById.get(id);
    const current = reference.methods.find((m) => m.id === methodId);
    if (account && (!current || !methodFitsAccount(current.kind, account.kind))) {
      setMethodId(
        reference.methods.find((m) => m.isEnabled && methodFitsAccount(m.kind, account.kind))?.id ?? null,
      );
    }
  };

  const needsTo = type === 'transfer' || type === 'card_payment';
  const accountLabel = needsTo ? 'From' : type === 'income' ? 'Into' : 'Paid from';
  const everyNumber = Number(every);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/settings/recurring', { replace: true });
  };

  const submit = async () => {
    setError(null);
    const parsed = parseRupeesToPaise(amount);
    const problem = !name.trim()
      ? 'Give the rule a name, like Room rent.'
      : !parsed.ok || parsed.paise === 0
        ? 'Enter the amount.'
        : accountId === null
          ? 'Choose the account.'
          : needsTo && toAccountId === null
            ? type === 'card_payment'
              ? 'Choose the card to pay.'
              : 'Choose where the money goes.'
            : kind !== null && categoryId === null
              ? 'Choose a category.'
              : methodId === null
                ? 'Choose a payment method.'
                : !Number.isInteger(everyNumber) || everyNumber < 1 || everyNumber > MAX_EVERY
                  ? 'Repeat every 1 to 99.'
                  : hasEnd && !endDate
                    ? 'Choose the end date, or turn off Ends on a date.'
                    : null;
    if (problem || !parsed.ok || accountId === null || methodId === null) {
      setError(problem ?? 'Check the form.');
      return;
    }
    const input = {
      name,
      type,
      amount: parsed.paise,
      accountId,
      toAccountId: needsTo ? toAccountId : null,
      categoryId: kind !== null ? categoryId : null,
      paymentMethodId: methodId,
      description,
      merchant: existing?.merchant ?? undefined,
      notes: existing?.notes ?? undefined,
      frequency,
      every: everyNumber,
      startDate,
      endDate: hasEnd ? endDate : null,
    };
    setBusy(true);
    try {
      let savedId: number;
      if (existing) {
        await services.recurring.update(existing.id, input);
        savedId = existing.id;
      } else {
        savedId = await services.recurring.create(input);
        await services.recurring.generate(todayLocal());
      }
      changed();
      showSnackbar({ text: existing ? 'Recurring rule updated' : 'Recurring rule saved' });
      if (existing) leave();
      else void navigate(`/settings/recurring/${String(savedId)}`, { replace: true });
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'RecurringError' || e.name === 'BalanceError')
          ? e.message
          : 'The rule could not be saved. Try again.',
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
      <SegmentedControl
        label="Kind of entry"
        options={TYPES.map((t) => ({ value: t, label: RECURRING_TYPE_LABEL[t] }))}
        value={type}
        onChange={(v) => {
          setType(v);
          // Accounts and categories differ by kind of entry, as in the transaction form.
          setAccountId(null);
          setToAccountId(null);
          setCategoryId(null);
        }}
      />
      <TextField
        label="Name"
        required
        value={name}
        maxLength={60}
        placeholder="Room rent"
        onChange={(e) => {
          setName(e.target.value);
        }}
      />
      <CurrencyField
        label="Amount"
        required
        value={amount}
        onValueChange={(t) => {
          setAmount(t);
        }}
      />
      {accountOptions.length === 0 ? (
        <MissingAccounts
          label={accountLabel}
          kinds={accountKindsFor(type, 'account')}
          onAdd={() => {
            void navigate(`/accounts/new?kind=${accountKindsFor(type, 'account')[0] ?? 'bank'}`);
          }}
        />
      ) : (
        <PickerField
          label={accountLabel}
          required
          options={accountOptions}
          value={accountId}
          onChange={pickAccount}
        />
      )}
      {needsTo ? (
        toOptions.length === 0 ? (
          <Banner tone="info">
            {type === 'card_payment' ? 'Add a credit card first.' : 'Add a second account first.'}
          </Banner>
        ) : (
          <PickerField
            label={type === 'card_payment' ? 'Card' : 'To'}
            required
            options={toOptions}
            value={toAccountId}
            onChange={setToAccountId}
          />
        )
      ) : null}
      {kind !== null ? (
        <PickerField
          label="Category"
          required
          options={categoryOptions}
          value={categoryId}
          onChange={setCategoryId}
          searchable
        />
      ) : null}
      <PickerField
        label="Payment method"
        required
        options={methodOptions}
        value={methodId}
        onChange={setMethodId}
      />

      <fieldset className="grid gap-1 pt-3">
        <legend className="text-md">Schedule</legend>
        {/* One row: Every [− 1 +] [Months ▾]. */}
        <div className="flex items-center gap-2">
          <Stepper
            label="Every"
            value={Number.isInteger(everyNumber) && everyNumber >= 1 ? everyNumber : 1}
            min={1}
            max={MAX_EVERY}
            unit={(UNITS.find((u) => u.value === frequency)?.label ?? '').toLowerCase()}
            onChange={(n) => {
              setEvery(String(n));
            }}
            className="min-w-0 flex-1"
          />
          <label className="sr-only" htmlFor={unitId}>
            Repeat unit
          </label>
          <select
            id={unitId}
            value={frequency}
            onChange={(e) => {
              const next = UNITS.find((u) => u.value === e.target.value);
              if (next) setFrequency(next.value);
            }}
            className="min-h-[var(--touch)] shrink-0 rounded-pill bg-paper-2 px-4 text-base font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-field-edge)] focus-visible:outline-2 focus-visible:outline-focus"
          >
            {UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
        {Number.isInteger(everyNumber) && everyNumber >= 1 ? (
          <p className="text-sm text-muted">{describeSchedule({ frequency, every: everyNumber })}</p>
        ) : null}
        <TextField
          label="First date"
          type="date"
          required
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
          }}
          help={
            !existing && startDate < todayLocal()
              ? 'Dates already passed each create an entry for you to review.'
              : 'A month-end date falls on the last day of shorter months.'
          }
        />
        <Switch label="Ends on a date" checked={hasEnd} onChange={setHasEnd} />
        {hasEnd ? (
          <TextField
            label="Last date"
            type="date"
            required
            value={endDate}
            min={startDate}
            onChange={(e) => {
              setEndDate(e.target.value);
            }}
          />
        ) : null}
      </fieldset>
      <TextField
        label="Description"
        value={description}
        maxLength={200}
        onChange={(e) => {
          setDescription(e.target.value);
        }}
      />
      <p className="py-2 text-sm text-muted">
        On each date an entry waits for you to confirm, edit or skip. Nothing changes your balances until you
        confirm.
        {existing ? ' A changed schedule continues after the entries already created.' : ''}
      </p>
      <FormActionBar>
        <Button variant="secondary" onClick={leave} disabled={busy}>
          Cancel
        </Button>
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          {existing ? 'Save changes' : 'Save rule'}
        </Button>
      </FormActionBar>
    </div>
  );
}
