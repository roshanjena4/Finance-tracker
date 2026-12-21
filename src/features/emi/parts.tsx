import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { BottomSheet } from '@/components/common/Overlay';
import { Switch } from '@/components/common/Switch';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { REMINDER_DAY_CHOICES } from '@/domain/emi/schedule';
import { AttachButton } from '@/features/lending/parts';
import { readChosenFile } from '@/features/lending/lending-format';
import { EMI_DOCUMENT_LABELS, type EmiDocumentLabel } from '@/services/emi-service';
import { cn } from '@/utils/cn';
import { EMI_DOCUMENT_LABEL_TEXT } from './emi-format';

export interface ReminderDraft {
  days: number[];
  time: string;
  overdueDaily: boolean;
}

/** Which days before each due date to be reminded, at what time, and daily while overdue. */
export function ReminderFields({
  value,
  onChange,
}: {
  value: ReminderDraft;
  onChange: (next: ReminderDraft) => void;
}) {
  return (
    <div className="grid gap-2">
      <fieldset className="grid gap-2">
        <legend className="pb-1 text-sm text-ink-2">Remind me before each due date</legend>
        <div className="flex flex-wrap gap-2">
          {REMINDER_DAY_CHOICES.map((d) => {
            const on = value.days.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                className={cn(
                  'min-h-[var(--control-h-compact)] rounded-pill px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                  on ? 'bg-accent text-accent-ink' : 'bg-paper-3 text-ink hover:bg-rule',
                )}
                onClick={() => {
                  onChange({
                    ...value,
                    days: on ? value.days.filter((x) => x !== d) : [...value.days, d].sort((a, b) => a - b),
                  });
                }}
              >
                {d === 1 ? '1 day' : `${String(d)} days`}
              </button>
            );
          })}
        </div>
      </fieldset>
      <TextField
        label="At"
        type="time"
        required
        value={value.time}
        onChange={(e) => {
          if (e.target.value) onChange({ ...value, time: e.target.value.slice(0, 5) });
        }}
      />
      <Switch
        label="Remind me every day while overdue"
        checked={value.overdueDaily}
        onChange={(overdueDaily) => {
          onChange({ ...value, overdueDaily });
        }}
      />
      <p className="text-sm text-muted">
        You are also reminded on the due date. Notifications need to be turned on in Reminders › settings.
      </p>
    </div>
  );
}

/** Adds a labelled document to a plan: what it is, an optional note, then the file. */
export function EmiDocumentSheet({
  open,
  planId,
  onClose,
  onSaved,
}: {
  open: boolean;
  planId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [label, setLabel] = useState<EmiDocumentLabel>('invoice');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open={open} title="Add a document" onClose={onClose}>
      <div className="grid gap-1">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <PickerField
          label="What is it?"
          required
          options={EMI_DOCUMENT_LABELS.map((l) => ({ value: l, label: EMI_DOCUMENT_LABEL_TEXT[l] }))}
          value={label}
          onChange={setLabel}
        />
        <TextField
          label="Note"
          value={note}
          maxLength={200}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        {busy ? (
          <Button loading loadingLabel="Saving">
            Saving
          </Button>
        ) : (
          <AttachButton
            label="Choose a photo or PDF"
            onFile={(file) => {
              setError(null);
              void readChosenFile(file).then(async (read) => {
                if (!read) return;
                if ('error' in read) {
                  setError(read.error);
                  return;
                }
                setBusy(true);
                try {
                  await services.emi.attachDocument(planId, read.data, read.type, label, note);
                  setNote('');
                  onSaved();
                } catch {
                  setError('It could not be attached. Try again.');
                } finally {
                  setBusy(false);
                }
              });
            }}
          />
        )}
      </div>
    </BottomSheet>
  );
}
