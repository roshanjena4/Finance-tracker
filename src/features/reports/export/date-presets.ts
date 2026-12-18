import { addMonths, monthOf, monthRange } from '@/domain/budgets/budget';

/** Quick date ranges for the transactions CSV. */
export type Preset = 'this' | 'last' | '3m' | 'custom';
export const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: 'this', label: 'This month' },
  { value: 'last', label: 'Last month' },
  { value: '3m', label: '3M' },
  { value: 'custom', label: 'Custom' },
];

/** The From/To dates a preset stands for, up to today. */
export function presetRange(preset: Exclude<Preset, 'custom'>, today: string): { from: string; to: string } {
  const current = monthOf(today);
  if (preset === 'this') return { from: monthRange(current).from, to: today };
  if (preset === 'last') return monthRange(addMonths(current, -1));
  return { from: monthRange(addMonths(current, -2)).from, to: today };
}
