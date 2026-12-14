import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { methodFitsAccount, type PaymentMethodKind } from '@/domain/transactions/types';
import type { PaymentMethodRecord } from '@/services/payment-method-service';
import type { AccountWithBalance } from '@/services/account-service';

const KIND_LABEL: Record<PaymentMethodKind, string> = {
  cash: 'Cash',
  upi: 'UPI app',
  debit_card: 'Debit card',
  bank_transfer: 'Bank transfer',
  credit_card: 'Credit card',
  other: 'Other',
};
const KIND_OPTIONS = (['upi', 'debit_card', 'bank_transfer', 'credit_card', 'cash', 'other'] as const).map(
  (k) => ({
    value: k,
    label: KIND_LABEL[k],
  }),
);

export function PaymentMethodsScreen() {
  const { changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({ methods: await s.methods.list(), accounts: await s.accounts.list() }),
    [],
  );
  const [editing, setEditing] = useState<PaymentMethodRecord | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (data.status === 'loading') return <SkeletonRows count={6} label="Loading payment methods" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Payment methods could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const accountName = (id: number | null) => data.data.accounts.find((a) => a.id === id)?.name;

  return (
    <div className="grid gap-4 pb-8">
      <Banner tone="info">
        UPI apps are ways to pay, not balances. A UPI payment changes the bank account you choose.
      </Banner>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <ul className="divide-y divide-rule">
        {data.data.methods.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => {
                setEditing(m);
              }}
              className="-mx-2 flex min-h-[var(--row-2)] w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-inner px-2 text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <span className="min-w-0">
                <span className="block font-medium">{m.name}</span>
                <span className="block truncate text-sm text-muted">
                  {KIND_LABEL[m.kind]}
                  {m.defaultAccountId ? `, linked to ${accountName(m.defaultAccountId) ?? 'an account'}` : ''}
                </span>
              </span>
              {!m.isEnabled ? <Badge tone="neutral">Off</Badge> : null}
            </button>
          </li>
        ))}
      </ul>
      <Button
        variant="secondary"
        className="justify-self-start"
        icon={<Plus className="size-4" aria-hidden="true" />}
        onClick={() => {
          setEditing('new');
        }}
      >
        Add payment method
      </Button>
      {editing ? (
        <MethodEditor
          method={editing === 'new' ? null : editing}
          accounts={data.data.accounts}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={(text) => {
            setEditing(null);
            setError(null);
            changed();
            showSnackbar({ text });
          }}
        />
      ) : null}
    </div>
  );
}

function MethodEditor({
  method,
  accounts,
  onClose,
  onSaved,
}: {
  method: PaymentMethodRecord | null;
  accounts: AccountWithBalance[];
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const { services } = useFinance();
  const [name, setName] = useState(method?.name ?? '');
  const [kind, setKind] = useState<PaymentMethodKind>(method?.kind ?? 'upi');
  const [linked, setLinked] = useState<number | null>(method?.defaultAccountId ?? null);
  const [enabled, setEnabled] = useState(method?.isEnabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fitting = accounts.filter((a) => a.isActive && methodFitsAccount(kind, a.kind));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (method) {
        await services.methods.update(method.id, { name, defaultAccountId: linked });
        if (enabled !== method.isEnabled) await services.methods.setEnabled(method.id, enabled);
      } else {
        await services.methods.create({ name, kind, defaultAccountId: linked });
      }
      onSaved(method ? 'Payment method updated' : 'Payment method added');
    } catch (e) {
      setError(e instanceof Error && e.name === 'PaymentMethodError' ? e.message : 'It could not be saved.');
      setBusy(false);
    }
  };

  return (
    <BottomSheet open title={method ? method.name : 'New payment method'} onClose={onClose}>
      <div className="grid gap-2">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Name"
          required
          value={name}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        {!method ? (
          <PickerField
            label="Kind"
            required
            searchable={false}
            options={KIND_OPTIONS}
            value={kind}
            onChange={(k) => {
              setKind(k);
              setLinked(null);
            }}
          />
        ) : null}
        {kind !== 'cash' ? (
          <>
            <PickerField
              label="Linked account"
              options={[{ value: 0, label: 'None' }, ...fitting.map((a) => ({ value: a.id, label: a.name }))]}
              value={linked ?? 0}
              onChange={(v) => {
                setLinked(v === 0 ? null : v);
              }}
              help="Filled in automatically when you choose this method."
            />
          </>
        ) : null}
        {method ? (
          <Switch label="Show in the transaction form" checked={enabled} onChange={setEnabled} />
        ) : null}
        <Button loading={busy} loadingLabel="Saving" onClick={() => void save()}>
          Save
        </Button>
      </div>
    </BottomSheet>
  );
}
