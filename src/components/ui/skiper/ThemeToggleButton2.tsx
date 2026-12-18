/**
 * Adapted from Skiper UI "Theme toggle buttons" (skiper4, free component), ThemeToggleButton2,
 * https://skiper-ui.com/v1/skiper4 (itself "inspired by and adapted from toggles.dev" by Alfie Jones).
 * Attribution: Skiper UI and toggles.dev (shown in Settings › About).
 *
 * Kept as published: the animated SVG (the sun's rays turn and fade as the clip slides into a moon),
 * its paths, 0.35 s easeInOut timings and framer-motion.
 * Changed for this app:
 * - Controlled: \`dark\` comes from the app's theme, and the click reports where it was tapped, so
 *   the theme reveal can start there (the original kept its own useState and switched nothing).
 * - Colours from tokens (ink on the raised surface) instead of black/white; an accessible name.
 * - Under reduced motion framer-motion jumps straight to the end state.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { useId } from 'react';
import { cn } from '@/utils/cn';

export function ThemeToggleButton2({
  dark,
  onToggle,
  className,
}: {
  dark: boolean;
  onToggle: (origin: { x: number; y: number }) => void;
  className?: string;
}) {
  const clipId = useId();
  const reduced = useReducedMotion();
  const transition = reduced ? { duration: 0 } : { ease: 'easeInOut' as const, duration: 0.35 };
  return (
    <button
      type="button"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={dark}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onToggle({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }}
      className={cn(
        'grid place-items-center rounded-pill bg-paper-3 text-ink transition-[background-color,transform] duration-[var(--dur-short)] active:scale-95',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        className,
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        fill="currentColor"
        strokeLinecap="round"
        viewBox="0 0 32 32"
        className="size-full"
      >
        <clipPath id={clipId}>
          <motion.path
            animate={{ y: dark ? 10 : 0, x: dark ? -12 : 0 }}
            transition={transition}
            d="M0-5h30a1 1 0 0 0 9 13v24H0Z"
          />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <motion.circle animate={{ r: dark ? 10 : 8 }} transition={transition} cx="16" cy="16" />
          <motion.g
            animate={{ rotate: dark ? -100 : 0, scale: dark ? 0.5 : 1, opacity: dark ? 0 : 1 }}
            transition={transition}
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M16 5.5v-4" />
            <path d="M16 30.5v-4" />
            <path d="M1.5 16h4" />
            <path d="M26.5 16h4" />
            <path d="m23.4 8.6 2.8-2.8" />
            <path d="m5.7 26.3 2.9-2.9" />
            <path d="m5.8 5.8 2.8 2.8" />
            <path d="m23.4 23.4 2.9 2.9" />
          </motion.g>
        </g>
      </svg>
    </button>
  );
}
