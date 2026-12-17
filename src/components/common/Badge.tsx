import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type BadgeTone = 'owed' | 'done' | 'error' | 'neutral' | 'income';

const tones: Record<BadgeTone, string> = {
  owed: 'bg-owed-tint text-owed-text',
  done: 'bg-accent-tint text-accent-text',
  error: 'bg-error-tint text-error',
  neutral: 'bg-paper-3 text-ink-2',
  income: 'bg-[color-mix(in_oklab,var(--color-income)_16%,var(--color-paper-2))] text-income',
};

/** A status: always a word, usually with an icon, never a coloured dot alone. */
export function Badge({ tone, icon, children }: { tone: BadgeTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-pill px-2 text-sm font-medium',
        tones[tone],
      )}
    >
      {icon}
      {children}
    </span>
  );
}
