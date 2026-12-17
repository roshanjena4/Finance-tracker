import { Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { cardClass } from '@/components/common/Surface';
import { Switch } from '@/components/common/Switch';
import { AddFab } from '@/components/layout/AddFab';
import type { RecurringRuleView, RecurringType } from '@/services/recurring-service';
import { cn } from '@/utils/cn';
import { todayLocal } from '@/utils/dates';
import { RECURRING_TYPE_LABEL, ruleAmountKind, ruleMeta } from './labels';

/** The type badge's colour carries its meaning: income green, spending red, moves neutral. */
const TYPE_TONE: Record<RecurringType, BadgeTone> = {
  income: 'income',
  expense: 'error',
  transfer: 'neutral',
  card_payment: 'neutral',
};

function RuleCard({ rule, onToggle }: { rule: RecurringRuleView; onToggle: (on: boolean) => void }) {
  return (
    <li className={cn(cardClass, 'grid gap-1 px-4 pt-3 pb-1')}>
      <Link
        to={`/settings/recurring/${String(rule.id)}`}
        className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-inner px-2 py-1 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        <span className={cn('grid min-w-0 gap-1', !rule.isEnabled && 'opacity-70')}>
          <span className="font-medium break-words">{rule.name}</span>
          <span className="text-sm text-muted">{ruleMeta(rule)}</span>
        </span>
        <span className="grid justify-items-end gap-1">
          <AmountText value={rule.amount} kind={ruleAmountKind(rule)} />
          <Badge tone={TYPE_TONE[rule.type]}>{RECURRING_TYPE_LABEL[rule.type]}</Badge>
        </span>
      </Link>
      <div className="border-t border-rule">
        <Switch
          label="Create entries"
          description={
            rule.isEnabled ? 'Running: each due date waits for your review' : 'Paused: no new entries'
          }
          checked={rule.isEnabled}
          onChange={onToggle}
        />
      </div>
    </li>
  );
}

/**
 * Settings › Recurring rules (MASTER_REQUIREMENTS §13): each rule in its own card with its type,
 * amount and a switch to pause or resume it. Pausing stops new entries; resuming starts again from
 * today (dates while paused are not created). New rules come from the "+" button.
 */
export function RecurringRulesScreen() {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const rules = useLoad((s) => s.recurring.list(), []);
  const [error, setError] = useState<string | null>(null);

  const toggle = (rule: RecurringRuleView, on: boolean) => {
    setError(null);
    services.recurring
      .setEnabled(rule.id, on, todayLocal())
      .then(() => {
        changed();
        showSnackbar({ text: on ? `${rule.name} resumed` : `${rule.name} paused` });
      })
      .catch(() => {
        setError(`${rule.name} could not be changed. Try again.`);
      });
  };

  const add = <AddFab label="Add a recurring rule" to="/settings/recurring/new" />;
  if (rules.status === 'loading') return <SkeletonRows count={3} label="Loading recurring rules" />;
  if (rules.status === 'error')
    return (
      <ErrorState
        title="Rules could not load"
        message="Your data is safe. Try again."
        onRetry={rules.retry}
      />
    );
  if (rules.data.length === 0)
    return (
      <>
        <EmptyState icon={<Repeat />} title="No recurring rules yet">
          <p>
            For salary, rent, bills and recharges. Tap + to add one; on each due date an entry waits for you
            to confirm, edit or skip.
          </p>
        </EmptyState>
        {add}
      </>
    );
  return (
    <div className="grid gap-3 pb-24">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <ul className="grid gap-3" aria-label="Recurring rules">
        {rules.data.map((rule) => (
          <RuleCard
            key={rule.id}
            rule={rule}
            onToggle={(on) => {
              toggle(rule, on);
            }}
          />
        ))}
      </ul>
      {add}
    </div>
  );
}
