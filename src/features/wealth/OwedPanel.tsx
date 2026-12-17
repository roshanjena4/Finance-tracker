import { HandCoins } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { PersonOwed } from '@/services/people-service';
import { todayLocal } from '@/utils/dates';

/**
 * Wealth › Owed to you: what people owe you from shared expenses, and recording their payments
 * (moved out of Investments, December 2026). The same records as before; counted once, under
 * assets, as "owed to you".
 */
export function OwedPanel() {
  const owed = useLoad((s) => s.people.owed(), []);
  const [settling, setSettling] = useState<PersonOwed | null>(null);
  const { changed } = useFinance();
  const showSnackbar = useSnackbar();

  if (owed.status === 'loading') return <SkeletonRows count={3} label="Loading what you are owed" />;
  if (owed.status === 'error')
    return (
      <ErrorState title="This could not load" message="Your data is safe. Try again." onRetry={owed.retry} />
    );
  const owing = owed.data.filter((o) => o.shared > 0);
  const total = owing.reduce((sum, o) => sum + o.shared, 0);

  return (
    <div className="grid gap-4">
      {owing.length === 0 ? (
        <EmptyState icon={<HandCoins />} title="Nobody owes you anything">
          <p>
            When you split an expense with someone, what they owe you appears here until they pay you back.
          </p>
        </EmptyState>
      ) : (
        <>
          <div className="grid gap-1 rounded-card bg-paper-2 p-4 shadow-raised">
            <span className="text-sm text-muted">Owed to you from shared expenses</span>
            <AmountText value={total} kind="owed" size="headline" />
          </div>
          <ul className="grid gap-2">
            {owing.map((o) => (
              <li
                key={o.personId}
                className="flex min-h-[var(--row-2)] items-center justify-between gap-3 rounded-card bg-paper-2 px-4 py-3 shadow-raised"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{o.name}</span>
                  <AmountText value={o.shared} kind="owed" />
                </span>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => {
                    setSettling(o);
                  }}
                >
                  Record payment
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {settling ? (
        <SettleSheet
          person={settling}
          onClose={() => {
            setSettling(null);
          }}
          onSaved={() => {
            setSettling(null);
            changed();
            showSnackbar({ text: 'Payment recorded' });
          }}
        />
      ) : null}
    </div>
  );
}

function SettleSheet({
  person,
  onClose,
  onSaved,
}: {
  person: PersonOwed;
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
                  e instanceof Error && e.name === 'PeopleError' ? e.message : 'It could not be saved.',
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
