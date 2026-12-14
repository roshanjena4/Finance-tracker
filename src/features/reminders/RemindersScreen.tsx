import { Bell, Check, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { TextField } from '@/components/forms/TextField';
import { isDaysBefore, type NotificationPreferences } from '@/domain/reminders/notifications';
import { formatDate, todayLocal } from '@/utils/dates';
import { REPEAT_LABEL } from './labels';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Settings › Reminders & notifications (MASTER_REQUIREMENTS §5.17, §18). */
export function RemindersScreen() {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({
      preferences: await s.reminders.preferences(),
      permission: await s.notifications.permission(),
      reminders: await s.reminders.list(),
    }),
    [],
  );
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<string | null>(null);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading reminders" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Reminders could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { preferences, permission, reminders } = data.data;
  const today = todayLocal();

  const save = async (next: NotificationPreferences) => {
    setError(null);
    try {
      await services.reminders.setPreferences(next);
      changed();
    } catch {
      setError('The setting could not be saved. Try again.');
    }
  };

  const turnOn = async (on: boolean) => {
    if (!on) {
      await save({ ...preferences, enabled: false });
      return;
    }
    const granted = permission === 'granted' ? 'granted' : await services.notifications.requestPermission();
    if (granted !== 'granted') {
      setError(
        'Android has blocked notifications for this app. Allow them in the phone’s Settings › Apps, then try again.',
      );
      changed();
      return;
    }
    await save({ ...preferences, enabled: true });
  };

  const flag = (key: 'cardDue' | 'recurring' | 'budgets' | 'reminders') => (on: boolean) => {
    void save({ ...preferences, [key]: on });
  };
  const blocked = preferences.enabled && permission === 'denied';

  return (
    <div className="grid gap-6 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <section aria-labelledby="notify-heading" className="grid gap-1">
        <SectionHeader title="Notifications" id="notify-heading" />
        <Switch
          label="Allow notifications"
          description="Shown at 9:00 on the day. They never include amounts, names or accounts."
          checked={preferences.enabled}
          onChange={(on) => void turnOn(on)}
        />
        {blocked ? (
          <Banner tone="warn">
            Android is blocking notifications for this app. Allow them in the phone’s settings.
          </Banner>
        ) : null}
        {preferences.enabled ? (
          <div className="grid gap-1 border-l-2 border-rule pl-4">
            <Switch label="Card bills due" checked={preferences.cardDue} onChange={flag('cardDue')} />
            {preferences.cardDue ? (
              <TextField
                label="Days before the due date"
                inputMode="numeric"
                maxLength={2}
                value={days ?? String(preferences.cardDaysBefore)}
                help="0 reminds you only on the due date. Up to 30."
                onChange={(e) => {
                  setDays(e.target.value.replace(/\D/g, ''));
                }}
                onBlur={() => {
                  if (days === null) return;
                  const n = Number(days);
                  if (days !== '' && isDaysBefore(n)) void save({ ...preferences, cardDaysBefore: n });
                  else setError('Choose 0 to 30 days before.');
                  setDays(null);
                }}
              />
            ) : null}
            <Switch
              label="Recurring entries to review"
              checked={preferences.recurring}
              onChange={flag('recurring')}
            />
            <Switch
              label="Budget warnings and overspending"
              checked={preferences.budgets}
              onChange={flag('budgets')}
            />
            <Switch label="Your reminders" checked={preferences.reminders} onChange={flag('reminders')} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="reminders-heading" className="grid gap-1">
        <SectionHeader
          title="Your reminders"
          id="reminders-heading"
          action={
            <Link to="/settings/reminders/new" className={linkButton}>
              <Plus className="size-4" aria-hidden="true" />
              Add
            </Link>
          }
        />
        {reminders.length === 0 ? (
          <div className="flex items-start gap-3 py-2 text-muted">
            <Bell className="size-5 shrink-0" aria-hidden="true" />
            <p className="text-sm">
              Add reminders for things like insurance renewals, society maintenance or a deposit maturing.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-rule">
            {reminders.map((r) => {
              const done = r.completedAt !== null;
              const late = !done && r.dueDate < today;
              return (
                <li key={r.id} className="flex items-center gap-1">
                  <Link
                    to={`/settings/reminders/${String(r.id)}`}
                    className="-ml-2 grid min-h-[var(--row-2)] flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className={done || !r.isEnabled ? 'min-w-0 opacity-70' : 'min-w-0'}>
                      <span className="block truncate font-medium">{r.title}</span>
                      <span
                        className={
                          late ? 'block truncate text-sm text-owed-text' : 'block truncate text-sm text-muted'
                        }
                      >
                        {done
                          ? `Done, was due ${formatDate(r.dueDate)}`
                          : `${late ? 'Was due' : 'Due'} ${formatDate(r.dueDate)}, ${REPEAT_LABEL[r.repeat]}${r.isEnabled ? '' : ', off'}`}
                      </span>
                    </span>
                    <ChevronRight className="size-5 text-muted" aria-hidden="true" />
                  </Link>
                  {!done ? (
                    <IconButton
                      label={`Mark ${r.title} done`}
                      onClick={() => {
                        services.reminders
                          .markDone(r.id)
                          .then(() => {
                            changed();
                            showSnackbar({
                              text: r.repeat === 'none' ? 'Reminder done' : 'Moved to its next date',
                            });
                          })
                          .catch(() => {
                            setError('The reminder could not be updated. Try again.');
                          });
                      }}
                    >
                      <Check className="size-5" aria-hidden="true" />
                    </IconButton>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
