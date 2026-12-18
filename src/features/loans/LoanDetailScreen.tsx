import { HandCoins, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Accordion, Card, MeterBar, cardClass } from '@/components/common/Surface';
import { useScreenHeader, type HeaderMenuItem } from '@/components/layout/screen-chrome';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { formatINRInline, parseRupeesToPaise } from '@/domain/money/money';
import type { TransactionRecord } from '@/services/transaction-service';
import { formatDate, todayLocal } from '@/utils/dates';
import { EditLoanSheet } from './EditLoanSheet';
import { MoneyFields } from './MoneyFields';

const ACTION_LABEL = { borrow: 'Borrowed', repay: 'Repaid', interest: 'Interest paid' } as const;

type Sheet = 'repay' | 'borrow' | null;

/** One loan you owe: figures, repayments and interest, and its history. */
export function LoanDetailScreen() {
  const { id } = useParams();
  const loanId = Number(id);
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      detail: await s.loans.get(loanId),
      accounts: await s.accounts.list(),
      methods: await s.methods.list(),
      categories: await s.categories.tree('expense'),
    }),
    [loanId],
  );
  const [sheet, setSheet] = useState<Sheet>(null);
  const [deleting, setDeleting] = useState<TransactionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [principal, setPrincipal] = useState('');
  const [interest, setInterest] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [sheetError, setSheetError] = useState<string | null>(null);
  /** The checked amounts waiting for the person to confirm them. */
  const [confirming, setConfirming] = useState<{ principal: number; interest: number } | null>(null);
  const [editing, setEditing] = useState(false);

  // The header names the loan; Edit lives under its ⋮ menu. Loans have no archive: a loan closes
  // on its own once it is fully repaid.
  const detail = data.status === 'ready' ? data.data.detail : null;
  const menu = useMemo<HeaderMenuItem[] | undefined>(
    () =>
      detail
        ? [
            {
              label: 'Edit',
              onSelect: () => {
                setEditing(true);
              },
            },
          ]
        : undefined,
    [detail],
  );
  useScreenHeader({ title: detail?.loan.lender, menu });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the loan" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This loan could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  if (!data.data.detail)
    return <ErrorState title="This loan no longer exists" message="It may have been deleted." />;
  const { loan, events } = data.data.detail;

  const open = (kind: Sheet) => {
    setPrincipal('');
    setInterest('');
    setSheetError(null);
    setDate(todayLocal());
    setSheet(kind);
  };

  /** Checks the sheet, then asks for confirmation before anything is saved. */
  const check = () => {
    setSheetError(null);
    const p = principal.trim() === '' ? { ok: true as const, paise: 0 } : parseRupeesToPaise(principal);
    const i = interest.trim() === '' ? { ok: true as const, paise: 0 } : parseRupeesToPaise(interest);
    if (!p.ok || !i.ok) {
      setSheetError('Check the amounts.');
      return;
    }
    if (accountId === null || methodId === null) {
      setSheetError('Choose the account and payment method.');
      return;
    }
    if (sheet === 'borrow' && p.paise === 0) {
      setSheetError('Enter the amount borrowed.');
      return;
    }
    if (sheet === 'repay' && p.paise === 0 && i.paise === 0) {
      setSheetError('Enter the amount repaid or the interest.');
      return;
    }
    if (sheet === 'repay' && i.paise > 0 && categoryId === null) {
      setSheetError('Choose a category for the interest.');
      return;
    }
    setConfirming({ principal: p.paise, interest: i.paise });
  };

  const save = async () => {
    if (!confirming || busy || accountId === null || methodId === null) return;
    setBusy(true);
    try {
      if (sheet === 'borrow') {
        await services.loans.record(loan.id, {
          action: 'borrow',
          date,
          amount: confirming.principal,
          accountId,
          paymentMethodId: methodId,
        });
      } else {
        await services.loans.repay(loan.id, {
          date,
          principal: confirming.principal,
          interest: confirming.interest,
          accountId,
          paymentMethodId: methodId,
          categoryId,
        });
      }
      changed();
      showSnackbar({ text: sheet === 'borrow' ? 'Borrowing recorded' : 'Repayment recorded' });
      setConfirming(null);
      setSheet(null);
    } catch (e) {
      setConfirming(null);
      setSheetError(e instanceof Error && e.message ? e.message : 'It could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const accountName = data.data.accounts.find((a) => a.id === accountId)?.name ?? 'the account';
  const paidPercent = loan.borrowed > 0 ? Math.min(100, Math.round((loan.repaid * 100) / loan.borrowed)) : 0;

  // All the loan's terms, unchanged, inside the collapsed "Loan details" card.
  const figures: [string, ReactNode][] = [
    ['Borrowed', <AmountText key="b" value={loan.borrowed} />],
    ['Repaid', <AmountText key="r" value={loan.repaid} />],
    ['Interest paid', <AmountText key="i" value={loan.interest} kind="expense" />],
    [
      'Interest rate',
      loan.interestRateBps !== null ? `${String(loan.interestRateBps / 100)}% a year` : 'Not set',
    ],
    ['Due', loan.dueDate ? formatDate(loan.dueDate) : 'No due date'],
    ['Borrowed on', formatDate(loan.borrowedOn)],
  ];
  const termsSummary = [
    loan.interestRateBps !== null ? `${String(loan.interestRateBps / 100)}% p.a.` : null,
    loan.dueDate ? `Due ${formatDate(loan.dueDate)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="grid gap-4 pb-8 pt-2">
      <section aria-label="What you owe" className={`${cardClass} grid gap-3 p-4`}>
        <div className="grid gap-1">
          <span className="flex items-center gap-2 text-sm text-muted">
            {loan.status === 'closed' ? 'Fully repaid' : 'Still owed'}
            {loan.status === 'closed' ? <Badge tone="done">Repaid</Badge> : null}
          </span>
          <AmountText value={loan.outstanding} kind="owed" size="hero" />
          {loan.description ? <span className="text-sm text-muted">{loan.description}</span> : null}
        </div>
        <div className="grid gap-1.5">
          <span className="flex items-center justify-between gap-2 text-sm">
            <span className="text-ink-2">
              {formatINRInline(loan.repaid)} paid of {formatINRInline(loan.borrowed)} borrowed
            </span>
            <Badge tone="income">{paidPercent}% paid</Badge>
          </span>
          <MeterBar percent={paidPercent} tone="income" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {loan.status === 'active' ? (
            <Button
              icon={<HandCoins className="size-4" aria-hidden="true" />}
              onClick={() => {
                open('repay');
              }}
            >
              Record repayment
            </Button>
          ) : null}
          <Button
            variant="secondary"
            className={loan.status === 'active' ? undefined : 'col-span-2'}
            icon={<Plus className="size-4" aria-hidden="true" />}
            onClick={() => {
              open('borrow');
            }}
          >
            Borrow more
          </Button>
        </div>
      </section>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Accordion title="Loan details" summary={termsSummary || `Borrowed ${formatDate(loan.borrowedOn)}`}>
        <dl className="divide-y divide-rule">
          {figures.map(([k, v]) => (
            <div key={k} className="flex min-h-[var(--row-1)] items-center justify-between gap-4 py-2">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
        {loan.notes ? <p className="whitespace-pre-wrap pt-2 text-sm text-ink-2">{loan.notes}</p> : null}
      </Accordion>

      <Card title="History">
        <ul className="divide-y divide-rule">
          {events.map((e) => (
            <li key={e.id} className="flex min-h-[var(--row-1)] items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block">{e.loanAction ? ACTION_LABEL[e.loanAction] : 'Loan'}</span>
                <span className="block text-sm text-muted">
                  {formatDate(e.date)} · {e.accountName ?? ''}
                </span>
              </span>
              <AmountText value={e.amount} kind={e.loanAction === 'interest' ? 'expense' : 'transfer'} />
              <IconButton
                label={`Delete ${e.loanAction ? ACTION_LABEL[e.loanAction].toLowerCase() : 'event'} on ${formatDate(e.date)}`}
                onClick={() => {
                  setDeleting(e);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      </Card>

      <BottomSheet
        open={sheet !== null}
        title={sheet === 'borrow' ? 'Borrow more' : 'Record a repayment'}
        onClose={() => {
          setSheet(null);
        }}
      >
        <div className="grid gap-1">
          {sheetError ? (
            <Banner tone="error" live>
              {sheetError}
            </Banner>
          ) : null}
          <CurrencyField
            label={sheet === 'borrow' ? 'Amount borrowed' : 'Principal repaid'}
            value={principal}
            help={sheet === 'repay' ? `You still owe ${formatINRInline(loan.outstanding)}.` : undefined}
            onValueChange={(t) => {
              setPrincipal(t);
            }}
          />
          {sheet === 'repay' ? (
            <>
              <CurrencyField
                label="Interest paid"
                value={interest}
                help="An expense. Leave empty if none."
                onValueChange={(t) => {
                  setInterest(t);
                }}
              />
              <PickerField
                label="Interest category"
                options={data.data.categories
                  .flatMap((c) => [c, ...c.children])
                  .filter((c) => c.isEnabled)
                  .map((c) => ({
                    value: c.id,
                    label: c.name,
                    indent: c.parentId !== null,
                    icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                  }))}
                value={categoryId}
                onChange={setCategoryId}
              />
            </>
          ) : null}
          <MoneyFields
            accounts={data.data.accounts}
            methods={data.data.methods}
            accountId={accountId}
            methodId={methodId}
            accountLabel={sheet === 'borrow' ? 'Received into' : 'Paid from'}
            onAccount={(idValue, method) => {
              setAccountId(idValue);
              setMethodId(method);
            }}
            onMethod={setMethodId}
          />
          <TextField
            label="Date"
            type="date"
            required
            value={date}
            min={loan.borrowedOn}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
          <Button onClick={check}>Save</Button>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={confirming !== null}
        title={sheet === 'borrow' ? 'Record this borrowing?' : 'Record this repayment?'}
        confirmLabel="Confirm"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => void save()}
      >
        {confirming
          ? sheet === 'borrow'
            ? `${formatINRInline(confirming.principal)} borrowed from ${loan.lender} into ${accountName} on ${formatDate(date)}. What you owe goes up by the same amount.`
            : `Pay ${formatINRInline(confirming.principal + confirming.interest)} to ${loan.lender} from ${accountName} on ${formatDate(date)}${confirming.interest > 0 ? ` (${formatINRInline(confirming.principal)} principal, ${formatINRInline(confirming.interest)} interest)` : ''}. What you owe goes down by ${formatINRInline(confirming.principal)}.`
          : ''}
      </ConfirmDialog>

      <EditLoanSheet
        open={editing}
        loan={loan}
        onClose={() => {
          setEditing(false);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this entry?"
        confirmLabel="Delete entry"
        destructive
        onCancel={() => {
          setDeleting(null);
        }}
        onConfirm={() => {
          if (!deleting) return;
          services.loans
            .deleteEvent(deleting.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Entry deleted' });
            })
            .catch((e: unknown) => {
              setError(
                e instanceof Error && (e.name === 'LoanError' || e.name === 'BalanceError')
                  ? e.message
                  : 'It could not be deleted. Try again.',
              );
            })
            .finally(() => {
              setDeleting(null);
            });
        }}
      >
        {deleting
          ? `${ACTION_LABEL[deleting.loanAction ?? 'borrow']} ${formatINRInline(deleting.amount)} on ${formatDate(deleting.date)}. The loan and ${deleting.accountName ?? 'the account'} go back to how they were before.`
          : ''}
      </ConfirmDialog>
    </div>
  );
}
