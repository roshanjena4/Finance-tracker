import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge must know our token names, or it cannot tell a size (`text-figure`) from a
 * colour (`text-expense`) and would drop one of them as a "conflict".
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['xs', 'sm', 'base', 'md', 'lg', 'xl', 'figure', 'entry'],
      color: [
        'paper',
        'paper-2',
        'paper-3',
        'ink',
        'ink-2',
        'muted',
        'rule',
        'field-edge',
        'accent',
        'accent-hi',
        'accent-ink',
        'accent-text',
        'accent-tint',
        'focus',
        'owed',
        'owed-ink',
        'owed-text',
        'owed-tint',
        'income',
        'expense',
        'transfer',
        'investment',
        'error',
        'error-tint',
        'error-ink',
        'scrim',
        'light',
        'snackbar-action',
        'cat-1',
        'cat-2',
        'cat-3',
        'cat-4',
        'cat-5',
        'cat-6',
        'cat-7',
        'cat-8',
        'cat-9',
        'cat-10',
      ],
      radius: ['card', 'inner', 'sheet', 'pill'],
      shadow: ['raised', 'sheet', 'fab'],
    },
  },
});

/** Joins class names and resolves conflicting Tailwind utilities (last one wins). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
