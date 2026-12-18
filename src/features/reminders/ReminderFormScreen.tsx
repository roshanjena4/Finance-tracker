import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { FormActionBar } from '@/components/layout/FormActionBar';
import { Chip } from '@/components/common/Chip';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { Stepper } from '@/components/forms/Stepper';
import { TextField } from '@/components/forms/TextField';
import {
  isDaysBefore,
  MAX_DAYS_BEFORE,
  REMINDER_REPEATS,
  type ReminderRepeat,
} from '@/domain/reminders/notifications';
import type { ReminderRecord } from '@/services/reminder-service';
import { formatDate, todayLocal } from '@/utils/dates';
import { REPEAT_SHORT } from './labels';

export function ReminderFormScreen() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const data = useLoad(
    async (s) => ({
      reminder: editId !== null ? await s.reminders.get(editId) : null,
      // Deposits with a maturity date still ahead can fill the form.
      maturing: (await s.investments.portfolio()).holdings
        .map((h) => h.investment)
        .filter((i) => i.status === 'active' && i.maturityDate !== null && i.maturityDate >= todayLocal()),
    }),
    [editId],
  );
  if (data.status === 'loading') return <SkeletonRows count={3} label="Loading the reminder" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not open" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  if (editId !== null && !data.data.reminder)
    return <ErrorState title="This reminder no longer exists" message="It may have been deleted." />;
  return (
    <ReminderForm
      existing={data.data.reminder}
      maturing={data.data.maturing.map((i) => ({ id: i.id, name: i.name, date: i.maturityDate ?? '' }))}
    />
  );
}

function ReminderForm({
  existing,
  maturing,
}: {
  existing: ReminderRecord | null;
  maturing: { id: number; name: string; date: string }[];
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const location = useLocation();
  const showSnackbar = useSnackbar();
  const [title, setTitle] = useState(existing?.title ?? '');
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? todayLocal());
  const [repeat, setRepeat] = useState<ReminderRepeat>(existing?.repeat ?? 'none');
  const [daysBefore, setDaysBefore] = useState(String(existing?.daysBefore ?? 0));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const leave = () => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/settings/reminders', { replace: true });
  };

  const submit = async () => {
    setError(null);
    const days = Number(daysBefore);
    if (!title.trim()) {
      setError('Give the reminder a title.');
      return;
    }
    if (!dueDate) {
      setError('Choose the date.');
      return;
    }
    if (daysBefore === '' || !isDaysBefore(days)) {
      setError('Remind 0 to 30 days before.');
      return;
    }
    setBusy(true);
    try {
      const input = { title, dueDate, repeat, daysBefore: days, notes };
      if (existing) await services.reminders.update(existing.id, input);
      else await services.reminders.create(input);
      changed();
      showSnackbar({ text: existing ? 'Reminder updated' : 'Reminder saved' });
      leave();
    } catch (e) {
      setError(
        e instanceof Error && (e.name === 'ReminderError' || e.name === 'BalanceError')
          ? e.message
          : 'The reminder could not be saved. Try again.',
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1 pb-8 pt-2">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {!existing && maturing.length > 0 ? (
        <div className="grid gap-2 pb-2">
          <p className="text-sm text-muted">Fill in from a deposit that matures:</p>
          <div className="flex flex-wrap gap-2">
            {maturing.map((m) => (
              <Chip
                key={m.id}
                onClick={() => {
                  setTitle(`${m.name} matures`.slice(0, 80));
                  setDueDate(m.date);
                  setRepeat('none');
                }}
              >
                {m.name}, {formatDate(m.date)}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <TextField
        label="Title"
        required
        value={title}
        maxLength={80}
        placeholder="Renew car insurance"
        onChange={(e) => {
          setTitle(e.target.value);
        }}
      />
      <TextField
        label="Date"
        type="date"
        required
        value={dueDate}
        onChange={(e) => {
          setDueDate(e.target.value);
        }}
      />
      <SegmentedControl
        label="Repeats"
        options={REMINDER_REPEATS.map((r) => ({ value: r, label: REPEAT_SHORT[r] }))}
        value={repeat}
        onChange={(v) => {
          setRepeat(v);
        }}
      />
      <Stepper
        label="Also remind me, days before"
        unit="days before"
        value={Number(daysBefore) || 0}
        min={0}
        max={MAX_DAYS_BEFORE}
        onChange={(n) => {
          setDaysBefore(String(n));
        }}
        className="py-2"
      />
      <TextField
        label="Notes"
        value={notes}
        maxLength={500}
        onChange={(e) => {
          setNotes(e.target.value);
        }}
      />
      <p className="py-2 text-sm text-muted">
        The notification shows the title and notes at 9:00 on the day (and the days before, if set).
      </p>
      {existing ? (
        <Switch
          label="Reminder on"
          checked={existing.isEnabled}
          onChange={(on) => {
            services.reminders
              .setEnabled(existing.id, on)
              .then(changed)
              .catch(() => {
                setError('The reminder could not be changed. Try again.');
              });
          }}
        />
      ) : null}
      <FormActionBar>
        {existing ? (
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" aria-hidden="true" />}
            onClick={() => {
              setConfirmDelete(true);
            }}
          >
            Delete
          </Button>
        ) : (
          <Button variant="secondary" onClick={leave} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button loading={busy} loadingLabel="Saving" onClick={() => void submit()}>
          {existing ? 'Save changes' : 'Save reminder'}
        </Button>
      </FormActionBar>
      {existing ? (
        <ConfirmDialog
          open={confirmDelete}
          title={`Delete ${existing.title}?`}
          confirmLabel="Delete reminder"
          destructive
          onCancel={() => {
            setConfirmDelete(false);
          }}
          onConfirm={() => {
            services.reminders
              .delete(existing.id)
              .then(() => {
                changed();
                showSnackbar({ text: 'Reminder deleted' });
                void navigate('/settings/reminders', { replace: true });
              })
              .catch(() => {
                setError('The reminder could not be deleted. Try again.');
                setConfirmDelete(false);
              });
          }}
        >
          Its notifications are cancelled. This cannot be undone.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
