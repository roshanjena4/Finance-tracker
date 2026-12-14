import type { ReminderRepeat } from '@/domain/reminders/notifications';

export const REPEAT_LABEL: Record<ReminderRepeat, string> = {
  none: 'Once',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

export const REPEAT_SHORT: Record<ReminderRepeat, string> = {
  none: 'Once',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};
