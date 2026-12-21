import {
  Bell,
  ChevronRight,
  CreditCard,
  PiggyBank,
  CalendarClock,
  Repeat,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Accordion, cardClass } from '@/components/common/Surface';
import { AddFab } from '@/components/layout/AddFab';
import { useScreenHeader } from '@/components/layout/screen-chrome';
import { nextReminderDate } from '@/domain/reminders/notifications';
import { REPEAT_LABEL } from '@/features/reminders/labels';
import type { InboxItem, InboxKind } from '@/services/notification-service';
import type { ReminderRecord } from '@/services/reminder-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';

/** An icon and a colour token per kind, so each item reads at a glance. */
const KIND: Record<InboxKind, { icon: LucideIcon; tone: string; label: string }> = {
  'card-bill': { icon: CreditCard, tone: '--color-owed-text', label: 'Card bill' },
  recurring: { icon: Repeat, tone: '--color-accent-text', label: 'Recurring entry' },
  reminder: { icon: Bell, tone: '--color-investment', label: 'Reminder' },
  budget: { icon: PiggyBank, tone: '--color-error', label: 'Budget' },
  emi: { icon: CalendarClock, tone: '--color-owed-text', label: 'EMI' },
};

function Glyph({ kind }: { kind: InboxKind }) {
  const k = KIND[kind];
  const Icon = k.icon;
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-pill"
      style={{
        color: `var(${k.tone})`,
        background: `color-mix(in oklab, var(${k.tone}) 16%, var(--color-paper-2))`,
      }}
    >
      <Icon className="size-5" />
    </span>
  );
}

function AttentionItem({ item }: { item: InboxItem }) {
  return (
    <li>
      <Link
        to={item.to}
        className={cn(
          cardClass,
          'grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-4 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        )}
      >
        <Glyph kind={item.kind} />
        <span className="grid min-w-0 gap-0.5">
          <span className="text-xs font-medium text-muted">
            {KIND[item.kind].label}
            {item.urgent ? <span className="text-error"> · Needs attention</span> : null}
          </span>
          <span className="font-medium break-words">{item.title}</span>
          <span className="text-sm text-ink-2">{item.body}</span>
        </span>
        <ChevronRight className="mt-2 size-5 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** A reminder card: tapping the card edits it; "Mark done" is a separate pill, well apart. */
function ReminderCard({ r, today, onDone }: { r: ReminderRecord; today: string; onDone?: () => void }) {
  const done = r.completedAt !== null;
  const late = !done && r.dueDate < today;
  const due = !done && r.dueDate === today;
  return (
    <li className={cn(cardClass, 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 pr-3 pl-2')}>
      <Link
        to={`/settings/reminders/${String(r.id)}`}
        className="grid min-h-[var(--row-1)] grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-inner px-2 py-1 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
      >
        <Glyph kind="reminder" />
        <span className={cn('min-w-0', (done || !r.isEnabled) && 'opacity-70')}>
          <span className="block font-medium break-words">{r.title}</span>
          <span className={cn('block text-sm', late ? 'text-error' : due ? 'text-owed-text' : 'text-muted')}>
            {done
              ? `Done, was due ${formatDate(r.dueDate)}`
              : [
                  late
                    ? `Overdue since ${formatDate(r.dueDate)}`
                    : due
                      ? 'Due today'
                      : `Due ${formatDate(r.dueDate)}`,
                  r.repeat === 'none' ? null : REPEAT_LABEL[r.repeat].toLowerCase(),
                  r.isEnabled ? null : 'off',
                ]
                  .filter(Boolean)
                  .join(', ')}
          </span>
        </span>
      </Link>
      {onDone ? (
        <button
          type="button"
          onClick={onDone}
          aria-label={`Mark ${r.title} done`}
          className="min-h-[var(--control-h-compact)] rounded-pill bg-accent-tint px-4 text-sm font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Mark done
        </button>
      ) : null}
    </li>
  );
}

/**
 * The bell's screen (owner's decision, December 2026): what needs attention first (bills, entries
 * to review, budgets), then your reminders. Notification switches sit behind the tune icon.
 */
export function NotificationsScreen() {
  const today = todayLocal();
  const navigate = useNavigate();
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const data = useLoad(
    async (s) => ({ inbox: await s.notifications.inbox(today), reminders: await s.reminders.list() }),
    [today],
  );
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState<ReminderRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const action = useMemo(
    () => ({
      label: 'Notification settings',
      icon: <SlidersHorizontal className="size-6" aria-hidden="true" />,
      onSelect: () => {
        void navigate('/notifications/settings');
      },
    }),
    [navigate],
  );
  useScreenHeader({ action });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading reminders" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="Reminders could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );

  // Reminders show once, in "Your reminders", with their own due state.
  const attention = data.data.inbox.filter((i) => i.kind !== 'reminder');
  const active = data.data.reminders
    .filter((r) => r.completedAt === null)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  const completed = data.data.reminders.filter((r) => r.completedAt !== null);

  const markDone = (r: ReminderRecord) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    services.reminders
      .markDone(r.id)
      .then(() => {
        changed();
        showSnackbar({ text: r.repeat === 'none' ? 'Reminder done' : 'Moved to its next date' });
      })
      .catch(() => {
        setError('The reminder could not be updated. Try again.');
      })
      .finally(() => {
        setBusy(false);
        setMarking(null);
      });
  };

  return (
    <div className="grid gap-6 pb-24">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      {attention.length > 0 ? (
        <section aria-labelledby="attention-heading" className="grid gap-2">
          <SectionHeader title="Needs attention" id="attention-heading" />
          <ul className="grid gap-2" aria-label="Needs attention">
            {attention.map((item) => (
              <AttentionItem key={item.key} item={item} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="reminders-heading" className="grid gap-2">
        <SectionHeader title="Your reminders" id="reminders-heading" />
        {active.length === 0 ? (
          <p className={cn(cardClass, 'p-4 text-sm text-muted')}>
            {attention.length === 0 ? 'You’re all caught up. ' : ''}Tap + to add reminders for things like
            insurance renewals, society maintenance or a deposit maturing.
          </p>
        ) : (
          <ul className="grid gap-2" aria-label="Your reminders">
            {active.map((r) => (
              <ReminderCard
                key={r.id}
                r={r}
                today={today}
                onDone={() => {
                  setMarking(r);
                }}
              />
            ))}
          </ul>
        )}
        {completed.length > 0 ? (
          <Accordion title={`Done (${String(completed.length)})`}>
            <ul className="grid gap-2">
              {completed.map((r) => (
                <ReminderCard key={r.id} r={r} today={today} />
              ))}
            </ul>
          </Accordion>
        ) : null}
      </section>

      <AddFab label="Add a reminder" to="/settings/reminders/new" />
      <ConfirmDialog
        open={marking !== null}
        title={marking ? `Mark “${marking.title}” done?` : ''}
        confirmLabel="Mark done"
        busy={busy}
        onCancel={() => {
          setMarking(null);
        }}
        onConfirm={() => {
          if (marking) markDone(marking);
        }}
      >
        {marking
          ? marking.repeat === 'none'
            ? 'It moves to Done and stops reminding you.'
            : `It moves to its next date, ${formatDate(nextReminderDate(marking) ?? marking.dueDate)}.`
          : null}
      </ConfirmDialog>
    </div>
  );
}
