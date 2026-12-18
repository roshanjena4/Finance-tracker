import { CalendarClock, ChevronRight, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Card, cardClass } from '@/components/common/Surface';
import { Switch } from '@/components/common/Switch';
import { useScreenHeader } from '@/components/layout/screen-chrome';
import { describeSchedule } from '@/domain/recurring/schedule';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';
import { PENDING_STATUS_LABEL, RECURRING_TYPE_LABEL, ruleAmountKind } from './labels';

const entryRow =
  'grid min-h-[var(--row-1)] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-inner px-2 py-2';

/**
 * A recurring rule: what it creates and when next (hero), its schedule, and the entries it made.
 * Edit is the pencil and Delete sits in the ⋮ menu (owner's brief, December 2026).
 */
export function RecurringRuleDetailScreen() {
  const { id } = useParams();
  const ruleId = Number(id);
  const { services, changed } = useFinance();
  const navigate = useNavigate();
  const showSnackbar = useSnackbar();
  const data = useLoad((s) => s.recurring.get(ruleId), [ruleId]);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const rule = data.status === 'ready' ? data.data?.rule : undefined;
  const action = useMemo(
    () =>
      rule
        ? {
            label: 'Edit rule',
            icon: <Pencil className="size-6" aria-hidden="true" />,
            onSelect: () => {
              void navigate(`/settings/recurring/${String(rule.id)}/edit`);
            },
          }
        : undefined,
    [rule, navigate],
  );
  const menu = useMemo(
    () =>
      rule
        ? [
            {
              label: 'Delete rule',
              destructive: true,
              onSelect: () => {
                setConfirmDelete(true);
              },
            },
          ]
        : undefined,
    [rule],
  );
  useScreenHeader({ title: rule?.name, action, menu });

  if (data.status === 'loading') return <SkeletonRows count={4} label="Loading the rule" />;
  if (data.status === 'error')
    return (
      <ErrorState
        title="This rule could not load"
        message="Your data is safe. Try again."
        onRetry={data.retry}
      />
    );
  if (!data.data)
    return <ErrorState title="This rule no longer exists" message="It may have been deleted." />;
  const { rule: r, history } = data.data;

  const schedule: [string, string][] = [
    ['Repeats', describeSchedule(r)],
    ['First date', formatDate(r.startDate)],
    ['Ends', r.endDate ? formatDate(r.endDate) : 'Never'],
    [r.toAccountName ? 'From' : 'Account', r.accountName],
    ...(r.toAccountName ? ([['To', r.toAccountName]] as [string, string][]) : []),
    ...(r.categoryName ? ([['Category', r.categoryName]] as [string, string][]) : []),
    ...(r.description ? ([['Description', r.description]] as [string, string][]) : []),
  ];
  const next = !r.isEnabled ? 'Paused' : r.nextDue ? formatDate(r.nextDue) : 'Ended';

  return (
    <div className="grid gap-4 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <section aria-label="Rule" className={cn(cardClass, 'grid gap-4 p-4')}>
        <div className="grid gap-1">
          <span className="flex items-center gap-2">
            <Badge tone="neutral">{RECURRING_TYPE_LABEL[r.type]}</Badge>
          </span>
          <h2 className="text-lg break-words">{r.name}</h2>
          <AmountText value={r.amount} kind={ruleAmountKind(r)} size="headline" />
        </div>
        <div className="flex items-center gap-3 rounded-inner bg-accent-tint px-3 py-2 text-accent-text">
          <CalendarClock className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm">Next entry</span>
            <span className="block font-semibold">{next}</span>
          </span>
        </div>
        <Switch
          label="Create entries"
          description={
            r.isEnabled
              ? 'New entries wait for your review on each due date'
              : 'Turned on again, it resumes from today'
          }
          checked={r.isEnabled}
          onChange={(on) => {
            setError(null);
            services.recurring
              .setEnabled(r.id, on, todayLocal())
              .then(() => {
                changed();
                showSnackbar({ text: on ? 'Rule turned on' : 'Rule turned off' });
              })
              .catch(() => {
                setError('The rule could not be changed. Try again.');
              });
          }}
        />
      </section>

      <Card title="Schedule">
        <dl className="divide-y divide-rule">
          {schedule.map(([k, v]) => (
            <div key={k} className="flex min-h-[var(--row-1)] items-baseline justify-between gap-4 py-2">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="text-right break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card title="Recent entries">
        {history.length === 0 ? (
          <p className="text-sm text-muted">No entries yet. The first one is created on {next}.</p>
        ) : (
          <ul className="divide-y divide-rule" aria-label="Recent entries">
            {history.map((h) => {
              const badge = (
                <Badge tone={h.status === 'pending' ? 'owed' : h.status === 'confirmed' ? 'done' : 'neutral'}>
                  {PENDING_STATUS_LABEL[h.status]}
                </Badge>
              );
              if (h.transactionId !== null)
                return (
                  <li key={h.id}>
                    <Link
                      to={`/transactions/${String(h.transactionId)}`}
                      aria-label={`${formatDate(h.dueDate)}, ${PENDING_STATUS_LABEL[h.status]}, open the transaction`}
                      className={cn(
                        entryRow,
                        'hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                      )}
                    >
                      <span>{formatDate(h.dueDate)}</span>
                      {badge}
                      <ChevronRight className="size-5 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                );
              if (h.status === 'pending')
                return (
                  <li key={h.id}>
                    <Link
                      to={`/transactions/new?pending=${String(h.id)}`}
                      aria-label={`${formatDate(h.dueDate)}, waiting for review, review it`}
                      className={cn(
                        entryRow,
                        'hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                      )}
                    >
                      <span>{formatDate(h.dueDate)}</span>
                      {badge}
                      <ChevronRight className="size-5 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                );
              return (
                <li key={h.id} className={entryRow}>
                  <span>{formatDate(h.dueDate)}</span>
                  {badge}
                  <span className="size-5" aria-hidden="true" />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${r.name}?`}
        confirmLabel="Delete rule"
        destructive
        busy={busy}
        onCancel={() => {
          setConfirmDelete(false);
        }}
        onConfirm={() => {
          setBusy(true);
          services.recurring
            .delete(r.id)
            .then(() => {
              changed();
              showSnackbar({ text: 'Recurring rule deleted' });
              void navigate('/settings/recurring', { replace: true });
            })
            .catch(() => {
              setError('The rule could not be deleted. Try again.');
              setBusy(false);
              setConfirmDelete(false);
            });
        }}
      >
        Entries waiting for review are removed. Transactions you already confirmed stay. To pause it instead,
        turn off Create entries.
      </ConfirmDialog>
    </div>
  );
}
