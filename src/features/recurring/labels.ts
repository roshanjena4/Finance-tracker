import { describeSchedule } from '@/domain/recurring/schedule';
import type { RecurringRuleView, RecurringType } from '@/services/recurring-service';
import { formatDate } from '@/utils/dates';

export const RECURRING_TYPE_LABEL: Record<RecurringType, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  card_payment: 'Card bill',
};

export const PENDING_STATUS_LABEL = {
  pending: 'Waiting',
  confirmed: 'Confirmed',
  skipped: 'Skipped',
} as const;

export function ruleAmountKind(rule: Pick<RecurringRuleView, 'type'>) {
  return rule.type === 'income' ? 'income' : rule.type === 'expense' ? 'expense' : 'transfer';
}

export function ruleMeta(rule: RecurringRuleView): string {
  const when = !rule.isEnabled ? 'Turned off' : rule.nextDue ? `Next ${formatDate(rule.nextDue)}` : 'Ended';
  return `${describeSchedule(rule)}, ${when}`;
}
