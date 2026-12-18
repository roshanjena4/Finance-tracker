import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import { MoneyFields } from '@/features/loans/MoneyFields';
import type { BorrowerRecord, LoanDetail, WitnessRecord } from '@/services/lending-service';
import { formatDate, todayLocal } from '@/utils/dates';
import { METHOD_OPTIONS, PERIOD_OPTIONS, parseTerms, type TermsState } from './lending-format';

const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && (e.name === 'LendingError' || e.name === 'BalanceError') ? e.message : fallback;

/** Name, phone, address, relationship, description and notes of someone you lend to. */
export function BorrowerSheet({
  open,
  borrower,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Null to add someone new. */
  borrower: BorrowerRecord | null;
  onClose: () => void;
  onSaved: (personId: number) => void;
}) {
  const { services } = useFinance();
  const [name, setName] = useState(borrower?.name ?? '');
  const [phone, setPhone] = useState(borrower?.phone ?? '');
  const [relationship, setRelationship] = useState(borrower?.relationship ?? '');
  const [address, setAddress] = useState(borrower?.address ?? '');
  const [description, setDescription] = useState(borrower?.description ?? '');
  const [notes, setNotes] = useState(borrower?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Enter their name.');
      return;
    }
    setBusy(true);
    const details = { phone, relationship, address, description, notes };
    try {
      if (borrower) {
        await services.lending.updateBorrower(borrower.id, name, details);
        onSaved(borrower.id);
      } else {
        onSaved(await services.lending.createBorrower(name, details));
      }
    } catch (e) {
      setError(errorText(e, 'It could not be saved. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} title={borrower ? 'Edit person' : 'Add a person'} onClose={onClose}>
      <form
        className="grid gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Name"
          required
          value={name}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TextField
          label="Phone number"
          type="tel"
          inputMode="tel"
          value={phone}
          maxLength={30}
          onChange={(e) => {
            setPhone(e.target.value);
          }}
        />
        <TextField
          label="Relationship"
          value={relationship}
          maxLength={60}
          placeholder="Friend, cousin, colleague"
          onChange={(e) => {
            setRelationship(e.target.value);
          }}
        />
        <TextAreaField
          label="Address"
          value={address}
          maxLength={300}
          rows={2}
          onChange={(e) => {
            setAddress(e.target.value);
          }}
        />
        <TextField
          label="Description"
          value={description}
          maxLength={300}
          placeholder="Who they are, where they work"
          onChange={(e) => {
            setDescription(e.target.value);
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
        <Button type="submit" loading={busy} loadingLabel="Saving">
          {borrower ? 'Save changes' : 'Add person'}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** A witness to a loan: name, and optionally phone and address. */
export function WitnessSheet({
  open,
  loanId,
  witness,
  onClose,
  onSaved,
}: {
  open: boolean;
  loanId: number;
  witness: WitnessRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [name, setName] = useState(witness?.name ?? '');
  const [phone, setPhone] = useState(witness?.phone ?? '');
  const [address, setAddress] = useState(witness?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open={open} title={witness ? 'Edit witness' : 'Add a witness'} onClose={onClose}>
      <form
        className="grid gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          if (!name.trim()) {
            setError('Enter the witness’s name.');
            return;
          }
          setBusy(true);
          const fields = { name, phone, address };
          (witness
            ? services.lending.updateWitness(witness.id, fields)
            : services.lending.addWitness(loanId, fields)
          )
            .then(onSaved)
            .catch((err: unknown) => {
              setError(errorText(err, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Name"
          required
          value={name}
          maxLength={60}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TextField
          label="Phone number"
          type="tel"
          inputMode="tel"
          value={phone}
          maxLength={30}
          onChange={(e) => {
            setPhone(e.target.value);
          }}
        />
        <TextAreaField
          label="Address"
          value={address}
          maxLength={300}
          rows={2}
          onChange={(e) => {
            setAddress(e.target.value);
          }}
        />
        <p className="pb-2 text-sm text-muted">Add their ID proof from the loan page after saving.</p>
        <Button type="submit" loading={busy} loadingLabel="Saving">
          {witness ? 'Save changes' : 'Add witness'}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** The interest choice: none, a fixed amount back, simple or compound at a rate a month or a year. */
export function TermsFields({
  value,
  onChange,
}: {
  value: TermsState;
  onChange: (next: TermsState) => void;
}) {
  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium text-ink-2">Interest</span>
      <SegmentedControl
        label="Interest"
        options={METHOD_OPTIONS}
        value={value.method}
        onChange={(method) => {
          onChange({ ...value, method });
        }}
      />
      <p className="pb-1 pt-1 text-sm text-muted">
        {value.method === 'none'
          ? 'Only the amount lent comes back.'
          : value.method === 'fixed'
            ? 'They pay back an agreed total, whatever the dates.'
            : value.method === 'simple'
              ? 'Interest on the amount still owed, day by day.'
              : 'Unpaid interest is added to the balance each month and earns interest too.'}
      </p>
      {value.method === 'simple' || value.method === 'compound' ? (
        <>
          <TextField
            label="Interest rate"
            required
            inputMode="decimal"
            suffix="%"
            value={value.rate}
            maxLength={6}
            onChange={(e) => {
              onChange({ ...value, rate: e.target.value.replace(/[^\d.]/g, '') });
            }}
          />
          <SegmentedControl
            label="Rate per"
            options={PERIOD_OPTIONS}
            value={value.period}
            onChange={(period) => {
              onChange({ ...value, period });
            }}
          />
        </>
      ) : null}
      {value.method === 'fixed' ? (
        <CurrencyField
          label="Total to be paid back"
          required
          value={value.agreed}
          help="The amount lent plus the fixed amount they agreed to add."
          onValueChange={(agreed) => {
            onChange({ ...value, agreed });
          }}
        />
      ) : null}
    </div>
  );
}

/** Changes the loan's name, interest terms, due date and notes. */
export function TermsSheet({
  open,
  loan,
  onClose,
  onSaved,
}: {
  open: boolean;
  loan: LoanDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const inv = loan.investment;
  const [name, setName] = useState(inv.name);
  const [terms, setTerms] = useState<TermsState>({
    method: loan.terms.method,
    rate: loan.terms.rateBps > 0 ? String(loan.terms.rateBps / 100) : '',
    period: loan.terms.period,
    agreed: loan.terms.agreedAmount !== null ? String(loan.terms.agreedAmount / 100) : '',
  });
  const [due, setDue] = useState(inv.expectedRepaymentDate ?? '');
  const [notes, setNotes] = useState(inv.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open={open} title="Edit loan" onClose={onClose}>
      <form
        className="grid gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const parsed = parseTerms(terms);
          if (!parsed.ok) {
            setError(parsed.error);
            return;
          }
          setBusy(true);
          services.lending
            .updateLoan(inv.id, { name, terms: parsed.terms, dueDate: due || null, notes })
            .then(onSaved)
            .catch((err: unknown) => {
              setError(errorText(err, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Name"
          required
          value={name}
          maxLength={100}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <TermsFields value={terms} onChange={setTerms} />
        <TextField
          label="Due date"
          type="date"
          value={due}
          min={inv.openedOn}
          onChange={(e) => {
            setDue(e.target.value);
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
        <p className="pb-2 text-sm text-muted">
          Repayments already recorded stay as they are; the interest estimate uses the new terms.
        </p>
        <Button type="submit" loading={busy} loadingLabel="Saving">
          Save changes
        </Button>
      </form>
    </BottomSheet>
  );
}

type RepayKind = 'full' | 'partial' | 'interest';
const REPAY_OPTIONS: readonly { value: RepayKind; label: string }[] = [
  { value: 'full', label: 'Full' },
  { value: 'partial', label: 'Partial' },
  { value: 'interest', label: 'Interest only' },
];

const rupees = (paise: number) => (paise > 0 ? String(paise / 100) : '');

/**
 * Money received back: everything (principal and the interest due), part of it, or interest only.
 * Asks for confirmation before anything is saved.
 */
export function RepaySheet({
  open,
  loan,
  onClose,
  onSaved,
}: {
  open: boolean;
  loan: LoanDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const ref = useLoad(
    async (s) => ({
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
      categories: await s.categories.tree('income'),
    }),
    [],
  );
  const p = loan.position;
  const hasInterest = loan.terms.method !== 'none';
  const [kind, setKind] = useState<RepayKind>('full');
  const [principal, setPrincipal] = useState(rupees(p.outstanding));
  const [interest, setInterest] = useState(rupees(p.interestDue));
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ principal: number; interest: number } | null>(null);
  const [busy, setBusy] = useState(false);

  if (ref.status !== 'ready') return null;
  const categories = ref.data.categories.flatMap((c) => [c, ...c.children]).filter((c) => c.isEnabled);
  const chosenCategory =
    categoryId ??
    categories.find((c) => /interest/i.test(c.name))?.id ??
    categories.find((c) => c.parentId === null)?.id ??
    null;
  const accountName = ref.data.accounts.find((a) => a.id === accountId)?.name ?? 'the account';

  const choose = (next: RepayKind) => {
    setKind(next);
    setError(null);
    if (next === 'full') {
      setPrincipal(rupees(p.outstanding));
      setInterest(rupees(p.interestDue));
    } else if (next === 'interest') {
      setPrincipal('');
      setInterest(rupees(p.interestDue));
    } else {
      setPrincipal('');
      setInterest('');
    }
  };

  const check = () => {
    setError(null);
    const pr =
      kind === 'interest' || principal.trim() === ''
        ? { ok: true as const, paise: 0 }
        : parseRupeesToPaise(principal);
    const ir = interest.trim() === '' ? { ok: true as const, paise: 0 } : parseRupeesToPaise(interest);
    if (!pr.ok || !ir.ok) {
      setError('Check the amounts.');
      return;
    }
    if (pr.paise + ir.paise === 0) {
      setError(kind === 'interest' ? 'Enter the interest received.' : 'Enter the amount received.');
      return;
    }
    if (pr.paise > p.outstanding) {
      setError(`That is more than the ${formatINRInline(p.outstanding)} still owed.`);
      return;
    }
    if (accountId === null || methodId === null) {
      setError('Choose the account and how they paid.');
      return;
    }
    if (ir.paise > 0 && chosenCategory === null) {
      setError('Choose a category for the interest.');
      return;
    }
    setConfirming({ principal: pr.paise, interest: ir.paise });
  };

  const save = async () => {
    if (!confirming || accountId === null || methodId === null) return;
    setBusy(true);
    try {
      await services.lending.repay(loan.investment.id, {
        date,
        principal: confirming.principal,
        interest: confirming.interest,
        accountId,
        paymentMethodId: methodId,
        categoryId: confirming.interest > 0 ? chosenCategory : null,
      });
      setConfirming(null);
      onSaved();
    } catch (e) {
      setConfirming(null);
      setError(errorText(e, 'It could not be saved. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <BottomSheet open={open} title="Record a repayment" onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          {hasInterest ? (
            <SegmentedControl label="Repayment" options={REPAY_OPTIONS} value={kind} onChange={choose} />
          ) : null}
          <p className="pb-1 pt-2 text-sm text-ink-2">
            {formatINRInline(p.outstanding)} principal still owed
            {hasInterest ? `, about ${formatINRInline(p.interestDue)} interest due today` : ''}.
          </p>
          {kind !== 'interest' ? (
            <CurrencyField
              label="Principal received"
              value={principal}
              onValueChange={(t) => {
                setPrincipal(t);
              }}
            />
          ) : null}
          {hasInterest ? (
            <>
              <CurrencyField
                label="Interest received"
                value={interest}
                help="Income when received. Leave empty if none."
                onValueChange={(t) => {
                  setInterest(t);
                }}
              />
              <PickerField
                label="Interest category"
                options={categories.map((c) => ({
                  value: c.id,
                  label: c.name,
                  indent: c.parentId !== null,
                  icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                }))}
                value={chosenCategory}
                onChange={setCategoryId}
              />
            </>
          ) : null}
          <MoneyFields
            accounts={ref.data.accounts}
            methods={ref.data.methods}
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
            label="Date"
            type="date"
            required
            value={date}
            min={loan.investment.openedOn}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <Button onClick={check}>Save</Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title="Record this repayment?"
        confirmLabel="Confirm"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => void save()}
      >
        {confirming
          ? `${formatINRInline(confirming.principal + confirming.interest)} from ${loan.borrower.name} into ${accountName} on ${formatDate(date)}${
              confirming.interest > 0 && confirming.principal > 0
                ? ` (${formatINRInline(confirming.principal)} principal, ${formatINRInline(confirming.interest)} interest)`
                : confirming.interest > 0
                  ? ' as interest'
                  : ''
            }.${confirming.principal === p.outstanding ? ' The loan is then fully repaid.' : ''}`
          : ''}
      </ConfirmDialog>
    </>
  );
}

/** More money lent on the same loan. */
export function LendMoreSheet({
  open,
  loan,
  onClose,
  onSaved,
}: {
  open: boolean;
  loan: LoanDetail;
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
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (ref.status !== 'ready') return null;
  const accountName = ref.data.accounts.find((a) => a.id === accountId)?.name ?? 'the account';
  return (
    <>
      <BottomSheet open={open} title="Lend more" onClose={onClose}>
        <div className="grid gap-1">
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <CurrencyField
            label="Amount lent"
            required
            value={amount}
            onValueChange={(t) => {
              setAmount(t);
            }}
          />
          <MoneyFields
            accounts={ref.data.accounts}
            methods={ref.data.methods}
            accountId={accountId}
            methodId={methodId}
            accountLabel="Paid from"
            onAccount={(id, method) => {
              setAccountId(id);
              setMethodId(method);
            }}
            onMethod={setMethodId}
          />
          <TextField
            label="Date"
            type="date"
            required
            value={date}
            min={loan.investment.openedOn}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <Button
            onClick={() => {
              setError(null);
              const parsed = parseRupeesToPaise(amount);
              if (!parsed.ok || parsed.paise === 0) {
                setError('Enter the amount lent.');
                return;
              }
              if (accountId === null || methodId === null) {
                setError('Choose the account and how you paid.');
                return;
              }
              setConfirming(parsed.paise);
            }}
          >
            Save
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title="Lend more?"
        confirmLabel="Confirm"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          if (confirming === null || accountId === null || methodId === null) return;
          setBusy(true);
          services.lending
            .lendMore(loan.investment.id, { date, amount: confirming, accountId, paymentMethodId: methodId })
            .then(() => {
              setConfirming(null);
              onSaved();
            })
            .catch((e: unknown) => {
              setConfirming(null);
              setError(errorText(e, 'It could not be saved. Try again.'));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {confirming !== null
          ? `${formatINRInline(confirming)} to ${loan.borrower.name} from ${accountName} on ${formatDate(date)}. What they owe goes up by the same amount.`
          : ''}
      </ConfirmDialog>
    </>
  );
}
