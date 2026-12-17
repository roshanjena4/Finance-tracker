import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { TextField } from '@/components/forms/TextField';
import { formatINRInline, groupIndian, parseRupeesToPaise } from '@/domain/money/money';
import { MoneyFields } from '@/features/loans/MoneyFields';
import { formatDate, todayLocal } from '@/utils/dates';

function paiseToText(paise: number): string {
  const rupees = groupIndian(String(Math.trunc(paise / 100)));
  return paise % 100 === 0 ? rupees : `${rupees}.${String(paise % 100).padStart(2, '0')}`;
}

/**
 * Pay a card's bill from a bank or cash account. The amount starts at what is still due; nothing
 * is saved until the person confirms "Pay ₹x to <card> from <account>?". A card payment moves
 * money between accounts; it is not an expense.
 */
export function PayBillSheet({
  card,
  due,
  onClose,
  onPaid,
}: {
  card: { id: number; name: string; paymentSourceAccountId: number | null };
  /** What to suggest: the latest statement's remaining amount, else everything owed. */
  due: number;
  onClose: () => void;
  onPaid: () => void;
}) {
  const { services } = useFinance();
  const ref = useLoad(
    async (s) => ({ accounts: await s.accounts.list(), methods: await s.methods.list() }),
    [],
  );
  const [amount, setAmount] = useState(due > 0 ? paiseToText(due) : '');
  const [accountId, setAccountId] = useState<number | null>(card.paymentSourceAccountId);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const accounts = ref.status === 'ready' ? ref.data.accounts : [];
  const from = accounts.find((a) => a.id === accountId);

  const check = () => {
    setError(null);
    const parsed = parseRupeesToPaise(amount);
    if (!parsed.ok || parsed.paise === 0) {
      setError('Enter the amount to pay.');
      return;
    }
    if (accountId === null || methodId === null) {
      setError('Choose the account it is paid from and the payment method.');
      return;
    }
    setConfirming(parsed.paise);
  };

  const pay = async () => {
    if (confirming === null || busy || accountId === null || methodId === null) return;
    setBusy(true);
    try {
      await services.transactions.create({
        type: 'card_payment',
        date,
        amount: confirming,
        accountId,
        toAccountId: card.id,
        paymentMethodId: methodId,
        description: '',
        merchant: '',
        notes: '',
      });
      onPaid();
    } catch (e) {
      setConfirming(null);
      setError(e instanceof Error && e.message ? e.message : 'The payment could not be saved. Try again.');
      setBusy(false);
    }
  };

  return (
    <>
      <BottomSheet open title={`Pay ${card.name}`} onClose={onClose}>
        {ref.status === 'loading' ? <SkeletonRows count={3} label="Loading accounts" /> : null}
        {ref.status === 'ready' ? (
          <div className="grid gap-1">
            {error ? (
              <Banner tone="error" live>
                {error}
              </Banner>
            ) : null}
            <CurrencyField
              label="Amount"
              required
              value={amount}
              help={due > 0 ? `${formatINRInline(due)} is due.` : undefined}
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
              onChange={(e) => {
                setDate(e.target.value);
              }}
            />
            <Button onClick={check}>Pay bill</Button>
          </div>
        ) : null}
      </BottomSheet>
      <ConfirmDialog
        open={confirming !== null}
        title={confirming !== null ? `Pay ${formatINRInline(confirming)} to ${card.name}?` : 'Pay the bill?'}
        confirmLabel="Confirm"
        busy={busy}
        onCancel={() => {
          setConfirming(null);
        }}
        onConfirm={() => void pay()}
      >
        {`From ${from?.name ?? 'the chosen account'} on ${formatDate(date)}. What you owe on the card goes down by the same amount.`}
      </ConfirmDialog>
    </>
  );
}
