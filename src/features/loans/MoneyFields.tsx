import { PickerField, type PickerOption } from '@/components/forms/PickerField';
import { Banner } from '@/components/common/Banner';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { AccountWithBalance } from '@/services/account-service';
import type { PaymentMethodRecord } from '@/services/payment-method-service';

/**
 * The bank or cash account money moves through, and how (shared by the loan, lending and EMI
 * forms). EMI plans may also be paid from a credit card (`includeCards`).
 */
export function MoneyFields({
  accounts,
  methods,
  accountId,
  methodId,
  accountLabel,
  onAccount,
  onMethod,
  includeCards = false,
}: {
  accounts: AccountWithBalance[];
  methods: PaymentMethodRecord[];
  accountId: number | null;
  methodId: number | null;
  accountLabel: string;
  onAccount: (id: number, defaultMethod: number | null) => void;
  onMethod: (id: number) => void;
  includeCards?: boolean;
}) {
  const usable = accounts.filter((a) => a.isActive && (includeCards || a.kind !== 'credit_card'));
  const account = usable.find((a) => a.id === accountId);
  const methodOptions: PickerOption<number>[] = methods
    .filter((m) => m.isEnabled && (!account || methodFitsAccount(m.kind, account.kind)))
    .map((m) => ({ value: m.id, label: m.name }));
  if (usable.length === 0)
    return <Banner tone="info">Add a bank or cash account first, from the Accounts tab.</Banner>;
  return (
    <>
      <PickerField
        label={accountLabel}
        required
        options={usable.map((a) => ({ value: a.id, label: a.name }))}
        value={accountId}
        onChange={(id) => {
          const next = usable.find((a) => a.id === id);
          const fit = next
            ? methods.find((m) => m.isEnabled && methodFitsAccount(m.kind, next.kind))
            : undefined;
          onAccount(id, fit?.id ?? null);
        }}
      />
      <PickerField
        label="Payment method"
        required
        options={methodOptions}
        value={methodId}
        onChange={onMethod}
      />
    </>
  );
}
