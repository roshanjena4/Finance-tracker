import { Banknote, CreditCard, Landmark, Pencil, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Card } from '@/components/common/Surface';
import { Switch } from '@/components/common/Switch';
import { AddFab } from '@/components/layout/AddFab';
import { cn } from '@/utils/cn';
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

/** The cards methods are grouped into, by kind. */
const GROUPS: { title: string; kinds: readonly PaymentMethodKind[] }[] = [
  { title: 'UPI apps', kinds: ['upi'] },
  { title: 'Cards & bank', kinds: ['debit_card', 'credit_card', 'bank_transfer'] },
  { title: 'Cash & other', kinds: ['cash', 'other'] },
];

const KIND_ICON: Record<PaymentMethodKind, LucideIcon> = {
  upi: Smartphone,
  debit_card: CreditCard,
  credit_card: CreditCard,
  bank_transfer: Landmark,
  cash: Banknote,
  other: Wallet,
};

/**
 * Settings › Payment methods: grouped cards with an icon per method and a switch that hides a
 * method from the transaction form's pickers. A subtitle appears only when it adds something (the
 * linked account); the method's kind is already said by its card.
 */
export function PaymentMethodsScreen() {
  const { services, changed } = useFinance();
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

  const toggle = (m: PaymentMethodRecord, enabled: boolean) => {
    setError(null);
    services.methods
      .setEnabled(m.id, enabled)
      .then(() => {
        changed();
        showSnackbar({ text: enabled ? `${m.name} shown in the transaction form` : `${m.name} hidden` });
      })
      .catch(() => {
        setError(`${m.name} could not be changed. Try again.`);
      });
  };

  return (
    <div className="grid gap-4 pb-24">
      <p className="text-sm text-muted">
        UPI apps are ways to pay, not balances: a UPI payment changes the bank account you choose. Switch off
        what you never use to hide it from the transaction form.
      </p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {GROUPS.map((group) => {
        const methods = data.data.methods.filter((m) => group.kinds.includes(m.kind));
        if (methods.length === 0) return null;
        return (
          <Card key={group.title} title={group.title}>
            <ul className="-my-1 divide-y divide-rule">
              {methods.map((m) => {
                const Icon = KIND_ICON[m.kind];
                const linked = m.defaultAccountId ? accountName(m.defaultAccountId) : undefined;
                return (
                  <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-1">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2',
                        !m.isEnabled && 'opacity-55',
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <Switch
                      label={m.name}
                      {...(linked ? { description: `Linked to ${linked}` } : {})}
                      checked={m.isEnabled}
                      onChange={(on) => {
                        toggle(m, on);
                      }}
                    />
                    <IconButton
                      label={`Edit ${m.name}`}
                      onClick={() => {
                        setEditing(m);
                      }}
                    >
                      <Pencil className="size-5" aria-hidden="true" />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
      <AddFab
        label="Add a payment method"
        onClick={() => {
          setEditing('new');
        }}
      />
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
      setError(
        e instanceof Error && (e.name === 'PaymentMethodError' || e.name === 'BalanceError')
          ? e.message
          : 'It could not be saved.',
      );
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
