import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { formatINR, groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import { formatDate, todayLocal } from '@/utils/dates';

/** A split person's payment, as offered from a transaction's Split card. */
export interface SplitPayment {
  personId: number;
  name: string;
  /** Prefilled: what they owe from this split, capped at what they owe in total. */
  suggested: number;
  /** Everything they still owe from shared expenses (the most that can be recorded). */
  outstanding: number;
  transactionTitle: string;
}

function rupeesText(paise: number): string {
  const whole = Math.trunc(paise / 100);
  const rest = paise % 100;
  return rest === 0
    ? groupIndian(String(whole))
    : `${groupIndian(String(whole))}.${String(rest).padStart(2, '0')}`;
}

/**
 * Records money a split person paid back (PeopleService.settle). The data model keeps one running
 * total per person, so the payment lowers that total; the note names the expense it came from.
 * Saving asks for confirmation first, because money moves into an account.
 */
export function SplitPaymentSheet({
  payment,
  onClose,
  onSaved,
}: {
  payment: SplitPayment;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const ref = useLoad(
    async (s) => ({ accounts: await s.accounts.list(), methods: await s.methods.list() }),
    [],
  );
  const [amount, setAmount] = useState(rupeesText(payment.suggested));
  const [accountId, setAccountId] = useState<number | null>(null);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const accounts =
    ref.status === 'ready' ? ref.data.accounts.filter((a) => a.isActive && a.kind !== 'credit_card') : [];
  const account = accounts.find((a) => a.id === accountId);
  const methods =
    ref.status === 'ready'
      ? ref.data.methods.filter((m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)))
      : [];

  return (
    <>
      <BottomSheet open title={`${payment.name} paid you back`} onClose={onClose}>
        <div className="grid gap-1">
          <p className="pb-2 text-sm text-ink-2">
            {payment.name} owes you {formatINR(payment.outstanding)} from shared expenses in total.
          </p>
          {error ? (
            <Banner tone="error" live>
              {error}
            </Banner>
          ) : null}
          <CurrencyField
            label="Amount received"
            required
            value={amount}
            onValueChange={(text) => {
              setAmount(text);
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
            className="mt-2 w-full"
            onClick={() => {
              setError(null);
              const parsed = parseRupeesToPaise(amount);
              if (!parsed.ok || parsed.paise === 0 || accountId === null || methodId === null) {
                setError('Enter the amount, the account and how they paid.');
                return;
              }
              if (parsed.paise > payment.outstanding) {
                setError(`That is more than ${payment.name} owes you (${formatINR(payment.outstanding)}).`);
                return;
              }
              setConfirming(parsed.paise);
            }}
          >
            Record payment
          </Button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title={`Record ${confirming !== null ? formatINR(confirming) : ''} from ${payment.name}?`}
        confirmLabel="Record payment"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => {
          if (confirming === null || accountId === null || methodId === null || busy) return;
          setBusy(true);
          services.people
            .settle({
              personId: payment.personId,
              date,
              amount: confirming,
              accountId,
              paymentMethodId: methodId,
              notes: `For ${payment.transactionTitle}`,
            })
            .then(onSaved)
            .catch((e: unknown) => {
              setError(
                e instanceof Error && (e.name === 'PeopleError' || e.name === 'BalanceError')
                  ? e.message
                  : 'It could not be saved.',
              );
              setBusy(false);
              setConfirming(null);
            });
        }}
      >
        It goes into {account?.name ?? 'the account'} on {formatDate(date)}, and what {payment.name} owes you
        goes down by the same amount.
      </ConfirmDialog>
    </>
  );
}
