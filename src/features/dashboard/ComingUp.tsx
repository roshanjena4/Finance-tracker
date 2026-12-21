import { Bell, CreditCard, Repeat, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SectionHeader } from '@/components/common/SectionHeader';
import { useSnackbar } from '@/components/common/snackbar-context';
import { cardClass } from '@/components/common/Surface';
import { formatINR } from '@/domain/money/money';
import { nextReminderDate } from '@/domain/reminders/notifications';
import type { PendingView } from '@/services/recurring-service';
import type { ReminderRecord } from '@/services/reminder-service';
import type { Dashboard } from '@/services/report-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';
import { ConfirmPendingDialog } from '@/features/recurring/ConfirmPendingDialog';

const primaryPill =
  'inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill bg-accent-tint px-3 text-sm font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-55';
const secondaryPill =
  'inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill px-3 text-sm font-medium text-ink-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-55';

function IconChip({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-pill"
      style={{
        color: `var(${tone})`,
        background: `color-mix(in oklab, var(${tone}) 16%, var(--color-paper-2))`,
      }}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** One row: what it is, its amount, and only the actions that make sense for it. */
function Row({
  icon,
  tone,
  title,
  meta,
  amount,
  actions,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  meta: ReactNode;
  amount?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className="grid gap-2 py-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <IconChip icon={icon} tone={tone} />
        <span className="min-w-0">
          <span className="block font-medium break-words">{title}</span>
          <span className="block text-sm text-muted">{meta}</span>
        </span>
        {amount ?? <span />}
      </div>
      <div className="flex flex-wrap justify-end gap-1">{actions}</div>
    </li>
  );
}

type Asking =
  | { kind: 'confirm' | 'skip'; pending: PendingView }
  | { kind: 'pause'; ruleId: number; name: string }
  | { kind: 'done'; reminder: ReminderRecord };

/** The confirm modal's words for each action. */
function describe(asking: Asking): { title: string; label: string; body: string } {
  switch (asking.kind) {
    case 'confirm':
      return {
        title: `Confirm ${asking.pending.rule.name}?`,
        label: 'Confirm entry',
        body: `${formatINR(asking.pending.rule.amount)} due ${formatDate(asking.pending.dueDate)} will be recorded as it is and counted in your balances.`,
      };
    case 'skip':
      return {
        title: `Skip ${asking.pending.rule.name}?`,
        label: 'Skip entry',
        body: `The entry due ${formatDate(asking.pending.dueDate)} will not be recorded. Your balances do not change.`,
      };
    case 'pause':
      return {
        title: `Pause ${asking.name}?`,
        label: 'Pause rule',
        body: 'No new entries are created while it is paused. Resume it from the rule any time; dates missed meanwhile are not created.',
      };
    case 'done':
      return {
        title: `Mark “${asking.reminder.title}” done?`,
        label: 'Mark done',
        body:
          asking.reminder.repeat === 'none'
            ? 'It moves to Done and stops reminding you.'
            : `It moves to its next date, ${formatDate(nextReminderDate(asking.reminder) ?? asking.reminder.dueDate)}.`,
      };
  }
}

/**
 * Home's "Coming up" (owner's brief, December 2026): each item with the actions that fit it.
 * - An entry waiting for review: Confirm, Edit, Skip.
 * - A card bill: Pay (opens Pay bill on the card), View.
 * - A recurring payment still ahead: View, Pause the rule.
 * - A reminder that is due or within its notice: Mark done, Edit.
 * Anything that changes data asks first in the confirm modal and runs once.
 */
export function ComingUp({
  d,
  pending,
  reminders,
}: {
  d: Dashboard;
  pending: PendingView[];
  reminders: ReminderRecord[];
}) {
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const showSnackbar = useSnackbar();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayLocal();

  const dueReminders = reminders
    .filter((r) => r.isEnabled && r.completedAt === null)
    .filter((r) => Math.round((Date.parse(r.dueDate) - Date.parse(today)) / 86_400_000) <= r.daysBefore)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  // Rules that already have an entry waiting are shown once, as that entry.
  const waitingRules = new Set(pending.map((p) => p.ruleId));
  const ahead = d.recurring.filter((r) => !waitingRules.has(r.ruleId)).slice(0, 3);
  if (pending.length === 0 && d.bills.length === 0 && ahead.length === 0 && dueReminders.length === 0)
    return null;

  const run = (work: () => Promise<unknown>, done: string, fail: string) => {
    if (busy) return;
    setBusy(true);
    work()
      .then(() => {
        changed();
        showSnackbar({ text: done });
      })
      .catch((e: unknown) => {
        // Not enough money (or credit) says which account and by how much.
        showSnackbar({ text: e instanceof Error && e.name === 'BalanceError' ? e.message : fail });
      })
      .finally(() => {
        setBusy(false);
        setAsking(null);
      });
  };

  const confirmAsked = () => {
    if (!asking) return;
    switch (asking.kind) {
      case 'confirm':
        return; // ConfirmPendingDialog records it, with the amount editable.
      case 'skip':
        run(
          () => services.recurring.skip(asking.pending.id),
          `${asking.pending.rule.name} skipped`,
          'It could not be skipped.',
        );
        return;
      case 'pause':
        run(
          () => services.recurring.setEnabled(asking.ruleId, false, today),
          `${asking.name} paused`,
          'It could not be paused.',
        );
        return;
      case 'done':
        run(
          () => services.reminders.markDone(asking.reminder.id),
          asking.reminder.repeat === 'none' ? 'Reminder done' : 'Moved to its next date',
          'The reminder could not be updated.',
        );
        return;
    }
  };

  return (
    <section aria-labelledby="home-upcoming" className="grid gap-2">
      <SectionHeader title="Coming up" id="home-upcoming" />
      <ul className={cn(cardClass, 'divide-y divide-rule px-4')}>
        {pending.map((p) => (
          <Row
            key={`pending-${String(p.id)}`}
            icon={Repeat}
            tone="--color-owed-text"
            title={p.rule.name}
            meta={`${formatDate(p.dueDate)}, waits for your review`}
            amount={
              <AmountText
                value={p.rule.amount}
                kind={
                  p.rule.type === 'income' ? 'income' : p.rule.type === 'expense' ? 'expense' : 'transfer'
                }
              />
            }
            actions={
              <>
                <button
                  type="button"
                  className={secondaryPill}
                  onClick={() => {
                    setAsking({ kind: 'skip', pending: p });
                  }}
                >
                  Skip
                </button>
                <Link to={`/transactions/new?pending=${String(p.id)}`} className={secondaryPill}>
                  Edit
                </Link>
                <button
                  type="button"
                  className={primaryPill}
                  onClick={() => {
                    setAsking({ kind: 'confirm', pending: p });
                  }}
                >
                  Confirm
                </button>
              </>
            }
          />
        ))}
        {d.bills.map((b) => (
          <Row
            key={`bill-${String(b.cardId)}`}
            icon={CreditCard}
            tone={b.overdue ? '--color-error' : '--color-owed-text'}
            title={`${b.name} bill`}
            meta={b.overdue ? <Badge tone="error">Overdue</Badge> : `Due ${formatDate(b.dueDate)}`}
            amount={<AmountText value={b.remaining} kind="owed" />}
            actions={
              <>
                <Link to={`/cards/${String(b.cardId)}`} className={secondaryPill}>
                  View
                </Link>
                <button
                  type="button"
                  className={primaryPill}
                  onClick={() => void navigate(`/cards/${String(b.cardId)}?pay=1`)}
                >
                  Pay
                </button>
              </>
            }
          />
        ))}
        {dueReminders.map((r) => (
          <Row
            key={`reminder-${String(r.id)}`}
            icon={Bell}
            tone={r.dueDate < today ? '--color-error' : '--color-investment'}
            title={r.title}
            meta={
              r.dueDate < today
                ? `Overdue since ${formatDate(r.dueDate)}`
                : r.dueDate === today
                  ? 'Due today'
                  : `Due ${formatDate(r.dueDate)}`
            }
            actions={
              <>
                <Link to={`/settings/reminders/${String(r.id)}`} className={secondaryPill}>
                  Edit
                </Link>
                <button
                  type="button"
                  className={primaryPill}
                  onClick={() => {
                    setAsking({ kind: 'done', reminder: r });
                  }}
                >
                  Mark done
                </button>
              </>
            }
          />
        ))}
        {ahead.map((r) => (
          <Row
            key={`rec-${String(r.ruleId)}-${r.date}`}
            icon={Repeat}
            tone="--color-ink-2"
            title={r.name}
            meta={`${formatDate(r.date)}, will wait for your review`}
            amount={
              <AmountText
                value={r.amount}
                kind={r.type === 'income' ? 'income' : r.type === 'expense' ? 'expense' : 'transfer'}
              />
            }
            actions={
              <>
                <button
                  type="button"
                  className={secondaryPill}
                  onClick={() => {
                    setAsking({ kind: 'pause', ruleId: r.ruleId, name: r.name });
                  }}
                >
                  Pause
                </button>
                <Link to={`/settings/recurring/${String(r.ruleId)}`} className={primaryPill}>
                  View
                </Link>
              </>
            }
          />
        ))}
      </ul>
      <ConfirmPendingDialog
        pending={asking?.kind === 'confirm' ? asking.pending : null}
        onClose={() => {
          setAsking(null);
        }}
      />
      <ConfirmDialog
        open={asking !== null && asking.kind !== 'confirm'}
        busy={busy}
        destructive={asking?.kind === 'skip'}
        title={asking ? describe(asking).title : ''}
        confirmLabel={asking ? describe(asking).label : ''}
        onCancel={() => {
          setAsking(null);
        }}
        onConfirm={confirmAsked}
      >
        {asking ? describe(asking).body : null}
      </ConfirmDialog>
    </section>
  );
}
