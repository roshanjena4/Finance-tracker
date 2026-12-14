import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Switch } from '@/components/common/Switch';
import { describeSchedule } from '@/domain/recurring/schedule';
import { formatDate, todayLocal } from '@/utils/dates';
import { PENDING_STATUS_LABEL, RECURRING_TYPE_LABEL, ruleAmountKind } from './labels';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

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
  const { rule, history } = data.data;

  const rows: [string, string][] = [
    ['Type', RECURRING_TYPE_LABEL[rule.type]],
    ['Repeats', describeSchedule(rule)],
    ['First date', formatDate(rule.startDate)],
    ['Ends', rule.endDate ? formatDate(rule.endDate) : 'Never'],
    ['Next entry', !rule.isEnabled ? 'Turned off' : rule.nextDue ? formatDate(rule.nextDue) : 'Ended'],
    [rule.toAccountName ? 'From' : 'Account', rule.accountName],
    ...(rule.toAccountName ? ([['To', rule.toAccountName]] as [string, string][]) : []),
    ...(rule.categoryName ? ([['Category', rule.categoryName]] as [string, string][]) : []),
    ...(rule.description ? ([['Description', rule.description]] as [string, string][]) : []),
  ];

  return (
    <div className="grid gap-4 pb-8 pt-2">
      <div className="grid gap-1">
        <h2 className="text-lg">{rule.name}</h2>
        <AmountText value={rule.amount} kind={ruleAmountKind(rule)} size="headline" />
      </div>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <Switch
        label="Create entries"
        description={
          rule.isEnabled
            ? 'New entries wait for your review on each due date'
            : 'Turned on again, it resumes from today'
        }
        checked={rule.isEnabled}
        onChange={(on) => {
          setError(null);
          services.recurring
            .setEnabled(rule.id, on, todayLocal())
            .then(() => {
              changed();
              showSnackbar({ text: on ? 'Rule turned on' : 'Rule turned off' });
            })
            .catch(() => {
              setError('The rule could not be changed. Try again.');
            });
        }}
      />
      <dl className="divide-y divide-rule">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-h-[var(--row-1)] items-baseline justify-between gap-4 py-2">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link to={`/settings/recurring/${String(rule.id)}/edit`} className={linkButton}>
          <Pencil className="size-4" aria-hidden="true" />
          Edit rule
        </Link>
        <Button
          variant="danger"
          size="compact"
          icon={<Trash2 className="size-4" aria-hidden="true" />}
          onClick={() => {
            setConfirmDelete(true);
          }}
        >
          Delete rule
        </Button>
      </div>
      {history.length > 0 ? (
        <section aria-labelledby="rule-history" className="grid gap-1">
          <SectionHeader title="Recent entries" id="rule-history" />
          <ul className="divide-y divide-rule">
            {history.map((h) => (
              <li key={h.id} className="flex min-h-[var(--row-1)] items-center justify-between gap-3 py-2">
                {h.transactionId !== null ? (
                  <Link
                    to={`/transactions/${String(h.transactionId)}`}
                    className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    {formatDate(h.dueDate)}
                  </Link>
                ) : (
                  <span>{formatDate(h.dueDate)}</span>
                )}
                <Badge tone={h.status === 'pending' ? 'owed' : h.status === 'confirmed' ? 'done' : 'neutral'}>
                  {PENDING_STATUS_LABEL[h.status]}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${rule.name}?`}
        confirmLabel="Delete rule"
        destructive
        busy={busy}
        onCancel={() => {
          setConfirmDelete(false);
        }}
        onConfirm={() => {
          setBusy(true);
          services.recurring
            .delete(rule.id)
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
