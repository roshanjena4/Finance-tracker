import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet } from '@/components/common/Overlay';
import { useSnackbar } from '@/components/common/snackbar-context';
import { TextAreaField } from '@/components/forms/TextAreaField';
import { TextField } from '@/components/forms/TextField';
import type { LoanView } from '@/services/loan-service';

/**
 * Edits a loan's terms (lender, description, interest rate, due date, notes) from the ⋮ menu.
 * Amounts are never edited here: they come from its borrowings and repayments.
 */
export function EditLoanSheet({
  open,
  loan,
  onClose,
}: {
  open: boolean;
  loan: LoanView;
  onClose: () => void;
}) {
  return open ? <EditLoanForm loan={loan} onClose={onClose} /> : null;
}

function EditLoanForm({ loan, onClose }: { loan: LoanView; onClose: () => void }) {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const [lender, setLender] = useState(loan.lender);
  const [description, setDescription] = useState(loan.description ?? '');
  const [rate, setRate] = useState(loan.interestRateBps === null ? '' : String(loan.interestRateBps / 100));
  const [dueDate, setDueDate] = useState(loan.dueDate ?? '');
  const [notes, setNotes] = useState(loan.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const ratePercent = rate.trim() === '' ? null : Number(rate);
    if (ratePercent !== null && (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100)) {
      setError('Enter an interest rate from 0 to 100%, or leave it empty.');
      return;
    }
    setBusy(true);
    try {
      await services.loans.updateDetails(loan.id, {
        lender,
        description,
        interestRateBps: ratePercent === null ? null : Math.round(ratePercent * 100),
        dueDate: dueDate || null,
        notes,
      });
      changed();
      showSnackbar({ text: 'Loan updated' });
      onClose();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'LoanError' || e.name === 'BalanceError')
          ? e.message
          : 'The loan could not be saved. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open title="Edit loan" onClose={onClose}>
      <div className="grid gap-1">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <TextField
          label="Lender"
          required
          maxLength={100}
          value={lender}
          onChange={(e) => {
            setLender(e.target.value);
          }}
        />
        <TextField
          label="Interest rate"
          inputMode="decimal"
          suffix={<span className="text-muted">% a year</span>}
          value={rate}
          onChange={(e) => {
            setRate(e.target.value.replace(/[^\d.]/g, ''));
          }}
        />
        <TextField
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(e) => {
            setDueDate(e.target.value);
          }}
        />
        <TextField
          label="Description"
          maxLength={200}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
          }}
        />
        <TextAreaField
          label="Notes"
          maxLength={1000}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
          }}
        />
        <Button loading={busy} loadingLabel="Saving" onClick={() => void save()}>
          Save changes
        </Button>
      </div>
    </BottomSheet>
  );
}
