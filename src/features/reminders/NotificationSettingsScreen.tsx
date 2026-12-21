import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Card } from '@/components/common/Surface';
import { Switch } from '@/components/common/Switch';
import { Stepper } from '@/components/forms/Stepper';
import { MAX_DAYS_BEFORE, type NotificationPreferences } from '@/domain/reminders/notifications';

/**
 * Notification switches (reached from the tune icon on the Reminders screen; they are set once and
 * rarely touched, so they no longer sit above the reminders themselves).
 */
export function NotificationSettingsScreen() {
  const { services, changed } = useFinance();
  const data = useLoad(
    async (s) => ({
      preferences: await s.reminders.preferences(),
      permission: await s.notifications.permission(),
    }),
    [],
  );
  const [error, setError] = useState<string | null>(null);

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading settings" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Settings could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  const { preferences, permission } = data.data;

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
  const flag = (key: 'cardDue' | 'recurring' | 'budgets' | 'reminders' | 'emi') => (on: boolean) => {
    void save({ ...preferences, [key]: on });
  };
  const blocked = preferences.enabled && permission === 'denied';

  return (
    <div className="grid gap-4 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <Card>
        <Switch
          label="Allow notifications"
          description="Shown at 9:00 on the day, with the name and amount."
          checked={preferences.enabled}
          onChange={(on) => void turnOn(on)}
        />
        {blocked ? (
          <Banner tone="warn">
            Android is blocking notifications for this app. Allow them in the phone’s settings.
          </Banner>
        ) : null}
      </Card>
      {preferences.enabled ? (
        <Card title="Notify me about">
          <Switch label="Card bills due" checked={preferences.cardDue} onChange={flag('cardDue')} />
          {preferences.cardDue ? (
            <Stepper
              label="Days before the due date"
              unit="days before"
              value={preferences.cardDaysBefore}
              min={0}
              max={MAX_DAYS_BEFORE}
              onChange={(n) => {
                void save({ ...preferences, cardDaysBefore: n });
              }}
              className="pl-4"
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
          <Switch label="EMI payments" checked={preferences.emi} onChange={flag('emi')} />
        </Card>
      ) : null}
    </div>
  );
}
