import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet } from '@/components/common/Overlay';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import { todayLocal } from '@/utils/dates';

/** Someone paid back what they owe from shared expenses (moved from the old Owed to you tab). */
export function SettleSheet({
  person,
  onClose,
  onSaved,
}: {
  person: { personId: number; name: string; shared: number };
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
  const [busy, setBusy] = useState(false);
  const accounts =
    ref.status === 'ready' ? ref.data.accounts.filter((a) => a.isActive && a.kind !== 'credit_card') : [];
  const account = accounts.find((a) => a.id === accountId);
  const methods =
    ref.status === 'ready'
      ? ref.data.methods.filter((m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)))
      : [];

  return (
    <BottomSheet open title={`${person.name} paid you back`} onClose={onClose}>
      <div className="grid gap-1">
        <p className="pb-2 text-sm text-ink-2">They owe {formatINR(person.shared)} from shared expenses.</p>
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <CurrencyField
          label="Amount received"
          required
          value={amount}
          onValueChange={(t) => {
            setAmount(t);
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
          loading={busy}
          loadingLabel="Saving"
          onClick={() => {
            const parsed = parseRupeesToPaise(amount);
            if (!parsed.ok || parsed.paise === 0 || accountId === null || methodId === null) {
              setError('Enter the amount, the account and how they paid.');
              return;
            }
            setBusy(true);
            services.people
              .settle({
                personId: person.personId,
                date,
                amount: parsed.paise,
                accountId,
                paymentMethodId: methodId,
              })
              .then(onSaved)
              .catch((e: unknown) => {
                setError(
                  e instanceof Error && (e.name === 'PeopleError' || e.name === 'BalanceError')
                    ? e.message
                    : 'It could not be saved.',
                );
                setBusy(false);
              });
          }}
        >
          Save
        </Button>
      </div>
    </BottomSheet>
  );
}
