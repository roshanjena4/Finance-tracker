import dayjs from 'dayjs';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { cardClass } from '@/components/common/Surface';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { emiFigures, type EmiType } from '@/domain/emi/schedule';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import { MoneyFields } from '@/features/loans/MoneyFields';
import { todayLocal } from '@/utils/dates';
import { EMI_TYPE_LABEL } from './emi-format';
import { parsePercentBps } from './emi-format';
import { ReminderFields, type ReminderDraft } from './parts';

type Kind = EmiType | 'credit_card';
const KIND_OPTIONS: readonly { value: Kind; label: string }[] = [
  { value: 'bank_loan', label: 'Bank loan' },
  { value: 'merchant', label: 'Merchant' },
  { value: 'credit_card', label: 'Credit card' },
];

const FORM_ID = 'emi-form';

/** Money text to paise: empty is null, anything unreadable is NaN (shown as an error). */
function paise(text: string): number | null {
  if (text.trim() === '') return null;
  const r = parseRupeesToPaise(text);
  return r.ok ? r.paise : Number.NaN;
}

/**
 * Adds an EMI plan (owner's request, December 2026): the purchase, the down payment, the lender's
 * EMI terms exactly as given, where each instalment is paid from, and reminders. The figures below
 * the terms show what the plan adds up to and warn when something does not match; they never
 * change what was entered.
 */
export function EmiFormScreen() {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
      categories: await s.categories.tree('expense'),
    }),
    [],
  );
  const [kind, setKind] = useState<Kind>('bank_loan');
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayLocal());
  const [price, setPrice] = useState('');
  const [down, setDown] = useState('');
  const [downAccount, setDownAccount] = useState<number | null>(null);
  const [downMethod, setDownMethod] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [emi, setEmi] = useState('');
  const [tenure, setTenure] = useState('');
  const [firstDue, setFirstDue] = useState(dayjs().add(1, 'month').format('YYYY-MM-DD'));
  const [payDay, setPayDay] = useState<number | null>(null);
  const [rate, setRate] = useState('');
  const [interest, setInterest] = useState('');
  const [fee, setFee] = useState('');
  const [other, setOther] = useState('');
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [reminders, setReminders] = useState<ReminderDraft>({
    days: [1, 3],
    time: '09:00',
    overdueDaily: true,
  });
  const [cardId, setCardId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <SkeletonRows count={5} label="Loading" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const { accounts, methods } = data.data;
  const categories = data.data.categories.flatMap((c) => [c, ...c.children]).filter((c) => c.isEnabled);
  const cards = accounts.filter((a) => a.kind === 'credit_card' && a.isActive);
  const day = payDay ?? (Number(firstDue.slice(8, 10)) || 1);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/wealth?tab=emi', { replace: true });
  };

  const p = paise(price);
  const d = paise(down) ?? 0;
  const e = paise(emi);
  const n = Number(tenure);
  const ready =
    p !== null &&
    !Number.isNaN(p) &&
    !Number.isNaN(d) &&
    e !== null &&
    !Number.isNaN(e) &&
    Number.isInteger(n) &&
    n > 0;
  const rateBps = parsePercentBps(rate);
  const figures = ready
    ? emiFigures({
        price: p,
        downPayment: d,
        emi: e,
        tenure: n,
        totalInterest: paise(interest),
        processingFee: paise(fee),
        otherCharges: paise(other),
        annualRateBps: typeof rateBps === 'number' ? rateBps : null,
        format: formatINRInline,
      })
    : null;

  const fail = (message: string): false => {
    setError(message);
    return false;
  };

  const submit = async () => {
    setError(null);
    if (kind === 'credit_card') return false;
    if (!name.trim()) return fail('Name the purchase.');
    if (p === null || Number.isNaN(p) || p <= 0) return fail('Enter the product price.');
    if (Number.isNaN(d) || d >= p) return fail('The down payment must be less than the price.');
    if (d > 0 && (downAccount === null || downMethod === null))
      return fail('Choose where the down payment was paid from.');
    if (categoryId === null) return fail('Choose a category for this purchase.');
    if (e === null || Number.isNaN(e) || e <= 0) return fail('Enter the EMI amount.');
    if (!Number.isInteger(n) || n < 1 || n > 600)
      return fail('Enter the number of instalments, from 1 to 600.');
    if (rateBps === 'invalid') return fail('Enter the interest rate as a percentage, for example 10.5.');
    for (const [v, what] of [
      [paise(interest), 'total interest'],
      [paise(fee), 'processing fee'],
      [paise(other), 'other charges'],
    ] as const)
      if (v !== null && Number.isNaN(v)) return fail(`Check the ${what}.`);
    if (sourceId === null || methodId === null) return fail('Choose where each instalment is paid from.');
    setBusy(true);
    try {
      const id = await services.emi.create({
        name,
        emiType: kind,
        lender,
        purchaseDate,
        price: p,
        downPayment: d,
        downPaymentAccountId: d > 0 ? downAccount : null,
        downPaymentMethodId: d > 0 ? downMethod : null,
        categoryId,
        sourceAccountId: sourceId,
        paymentMethodId: methodId,
        emi: e,
        tenure: n,
        firstDueDate: firstDue,
        payDay: day,
        annualRateBps: typeof rateBps === 'number' ? rateBps : null,
        totalInterest: paise(interest),
        processingFee: paise(fee),
        otherCharges: paise(other),
        notes,
        reminders: {
          on: reminders.days.length > 0 || reminders.overdueDaily,
          days: reminders.days.join(','),
          time: reminders.time,
          overdueDaily: reminders.overdueDaily,
        },
      });
      changed();
      showSnackbar({ text: 'EMI plan saved' });
      void navigate(`/emi/${String(id)}`, { replace: true });
      return true;
    } catch (err) {
      setError(
        err instanceof Error &&
          (err.name === 'EmiError' || err.name === 'BalanceError' || err.name === 'TransactionError')
          ? err.message
          : 'The plan could not be saved. Try again.',
      );
      setBusy(false);
      return false;
    }
  };

  return (
    <form
      id={FORM_ID}
      className="grid gap-1 pb-8 pt-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        void submit();
      }}
    >
      <SegmentedControl label="Kind of EMI" options={KIND_OPTIONS} value={kind} onChange={setKind} />
      {kind === 'credit_card' ? (
        <div className="grid gap-3 pt-3">
          <p className="text-sm text-ink-2">
            A card EMI starts from a purchase already on the card. The bank bills one instalment on each
            statement, and paying the card bill pays it, so it is set up from the card and never counted
            twice.
          </p>
          {cards.length === 0 ? (
            <Banner tone="info">Add a credit card first, from Wealth › Cards.</Banner>
          ) : (
            <>
              <PickerField
                label="Card"
                required
                options={cards.map((c) => ({ value: c.id, label: c.name }))}
                value={cardId}
                onChange={setCardId}
              />
              {cardId !== null ? (
                <Link
                  to={`/cards/${String(cardId)}/emi/new`}
                  className="inline-flex min-h-[var(--control-h)] items-center justify-center rounded-pill bg-accent px-6 font-semibold text-accent-ink hover:bg-accent-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  Convert a purchase on this card
                </Link>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <>
          <p className="pb-2 pt-1 text-sm text-muted">
            {EMI_TYPE_LABEL[kind]}. The down payment and each instalment count as spending when paid. Fields
            marked * are required.
          </p>
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <h2 className="pt-2 text-md">Purchase</h2>
          <TextField
            label="Product or purchase"
            required
            value={name}
            maxLength={80}
            placeholder="For example: Phone"
            onChange={(ev) => {
              setName(ev.target.value);
            }}
          />
          <TextField
            label={kind === 'bank_loan' ? 'Bank' : 'Merchant or finance company'}
            value={lender}
            maxLength={60}
            onChange={(ev) => {
              setLender(ev.target.value);
            }}
          />
          <PickerField
            label="Category"
            required
            options={categories.map((c) => ({
              value: c.id,
              label: c.name,
              indent: c.parentId !== null,
              icon: <CategoryGlyph icon={c.icon} color={c.color} />,
            }))}
            value={categoryId}
            onChange={setCategoryId}
          />
          <TextField
            label="Purchase date"
            type="date"
            required
            value={purchaseDate}
            onChange={(ev) => {
              setPurchaseDate(ev.target.value);
            }}
          />
          <CurrencyField label="Total price" required value={price} onValueChange={setPrice} />
          <CurrencyField
            label="Down payment"
            value={down}
            help="Paid now; counted as spending today. Leave empty if none."
            onValueChange={setDown}
          />
          {d > 0 && !Number.isNaN(d) ? (
            <MoneyFields
              accounts={accounts}
              methods={methods}
              accountId={downAccount}
              methodId={downMethod}
              accountLabel="Down payment paid from"
              includeCards
              onAccount={(id, m) => {
                setDownAccount(id);
                setDownMethod(m);
              }}
              onMethod={setDownMethod}
            />
          ) : null}

          <h2 className="pt-4 text-md">EMI terms</h2>
          <p className="pb-1 text-sm text-muted">Enter them exactly as the lender gave them.</p>
          <CurrencyField label="EMI amount" required value={emi} onValueChange={setEmi} />
          <TextField
            label="Number of instalments"
            required
            inputMode="numeric"
            value={tenure}
            onChange={(ev) => {
              setTenure(ev.target.value.replace(/\D/g, '').slice(0, 3));
            }}
          />
          <TextField
            label="First EMI date"
            type="date"
            required
            value={firstDue}
            min={purchaseDate}
            onChange={(ev) => {
              setFirstDue(ev.target.value);
            }}
          />
          <PickerField
            label="Monthly payment day"
            required
            options={Array.from({ length: 31 }, (_, i) => ({
              value: i + 1,
              label: i + 1 >= 29 ? `${String(i + 1)} (or the month’s last day)` : String(i + 1),
            }))}
            value={day}
            onChange={setPayDay}
          />
          <TextField
            label="Interest rate a year"
            inputMode="decimal"
            suffix="%"
            value={rate}
            help="Optional. 0 for no-cost EMI."
            error={rateBps === 'invalid' ? 'Enter a percentage, for example 10.5.' : undefined}
            onChange={(ev) => {
              setRate(ev.target.value);
            }}
          />
          <CurrencyField
            label="Total interest"
            value={interest}
            help="Optional, from the lender."
            onValueChange={setInterest}
          />
          <CurrencyField label="Processing fee" value={fee} help="Optional." onValueChange={setFee} />
          <CurrencyField label="Other charges" value={other} help="Optional." onValueChange={setOther} />

          {figures ? (
            <section aria-label="What the plan adds up to" className={`${cardClass} my-2 grid gap-2 p-4`}>
              <dl className="grid gap-1 text-sm">
                {(
                  [
                    ['Financed', figures.financed],
                    ['Total EMI payable', figures.totalEmi],
                    ['Interest and charges in the EMIs', figures.difference],
                    ['Total cost', figures.totalCost],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4">
                    <dt className="text-muted">{k}</dt>
                    <dd className={k === 'Total cost' ? 'font-semibold' : undefined}>{formatINRInline(v)}</dd>
                  </div>
                ))}
              </dl>
              {figures.warnings.map((w) => (
                <Banner key={w} tone="warn">
                  {w} You can still save it as the lender gave it.
                </Banner>
              ))}
            </section>
          ) : null}

          <h2 className="pt-4 text-md">Paying each instalment</h2>
          <p className="pb-1 text-sm text-muted">
            Fixed for the plan: every payment you confirm is recorded from here.
          </p>
          <MoneyFields
            accounts={accounts}
            methods={methods}
            accountId={sourceId}
            methodId={methodId}
            accountLabel="Paid from"
            includeCards
            onAccount={(id, m) => {
              setSourceId(id);
              setMethodId(m);
            }}
            onMethod={setMethodId}
          />

          <h2 className="pt-4 text-md">Reminders</h2>
          <ReminderFields value={reminders} onChange={setReminders} />

          <TextAreaField
            label="Notes"
            value={notes}
            maxLength={2000}
            onChange={(ev) => {
              setNotes(ev.target.value);
            }}
          />
          <p className="pt-2 text-sm text-muted">
            After saving, add the invoice and loan papers on the plan’s page.
          </p>
        </>
      )}

      <FormActionBar>
        <Button variant="secondary" onClick={leave} disabled={busy}>
          Cancel
        </Button>
        {kind !== 'credit_card' ? (
          <Button type="submit" form={FORM_ID} loading={busy} loadingLabel="Saving">
            Save plan
          </Button>
        ) : null}
      </FormActionBar>
    </form>
  );
}
