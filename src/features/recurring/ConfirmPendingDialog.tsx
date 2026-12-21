import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { ConfirmDialog } from '@/components/common/Overlay';
import { useSnackbar } from '@/components/common/snackbar-context';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { formatINR, parseRupeesToPaise } from '@/domain/money/money';
import type { PendingView } from '@/services/recurring-service';
import { formatDate } from '@/utils/dates';

/** The rule's amount as the field shows it: "15000" or "15000.50". */
function amountText(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${String(rupees)}.${String(rest).padStart(2, '0')}`;
}

const SHOWN_ERRORS = new Set(['RecurringError', 'TransactionError', 'BalanceError']);

/**
 * Confirms a recurring entry waiting for review, with its amount editable (owner's request,
 * December 2026): when only part of the rent came in, record what did without editing the whole
 * entry. The rule keeps its own amount for the next time.
 */
export function ConfirmPendingDialog(props: { pending: PendingView | null; onClose: () => void }) {
  // Keyed by the entry, so each one starts from its own rule's amount.
  return <Dialog key={props.pending?.id ?? 'none'} {...props} />;
}

function Dialog({ pending, onClose }: { pending: PendingView | null; onClose: () => void }) {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const [text, setText] = useState(() => (pending ? amountText(pending.rule.amount) : ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = text.trim() === '' ? null : parseRupeesToPaise(text);
  const amount = parsed?.ok ? parsed.paise : null;
  const changedAmount = pending !== null && amount !== null && amount !== pending.rule.amount;

  const confirm = () => {
    if (!pending || busy) return;
    if (amount === null || amount <= 0) {
      setError('Enter the amount, more than zero.');
      return;
    }
    setBusy(true);
    setError(null);
    services.recurring
      .confirmAmount(pending.id, amount)
      .then(() => {
        changed();
        showSnackbar({ text: `${pending.rule.name} recorded` });
        onClose();
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error && SHOWN_ERRORS.has(e.name)
            ? e.message
            : 'It could not be recorded. Use Edit to check it.',
        );
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <ConfirmDialog
      open={pending !== null}
      title={pending ? `Confirm ${pending.rule.name}?` : ''}
      confirmLabel={changedAmount ? 'Confirm this amount' : 'Confirm entry'}
      busy={busy}
      onCancel={onClose}
      onConfirm={confirm}
    >
      {pending ? (
        <div className="grid gap-3">
          <p>
            Due {formatDate(pending.dueDate)}. It will be recorded and counted in your balances. Change the
            amount if a different amount came in or went out.
          </p>
          <CurrencyField
            label="Amount"
            value={text}
            error={error ?? undefined}
            onValueChange={(next) => {
              setText(next);
              setError(null);
            }}
            help={changedAmount ? `The rule stays at ${formatINR(pending.rule.amount)}.` : undefined}
          />
        </div>
      ) : null}
    </ConfirmDialog>
  );
}
