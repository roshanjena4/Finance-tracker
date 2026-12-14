/**
 * Adapted from Skiper UI "Theme toggle btn" (skiper26, free component), https://skiper-ui.com/v1/skiper26
 * Kept: the half-moon mark that turns half a revolution between light and dark.
 * Changed: drawn with tokens (currentColor and --color-paper) instead of black and white,
 * rotated with a CSS transform instead of framer-motion, and decorative (aria-hidden):
 * the control that holds it carries the label.
 */
import { cn } from '@/utils/cn';

export function ThemeToggleIcon({ dark, className }: { dark: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn('size-6 shrink-0', className)}
    >
      <g
        className="origin-center transition-transform duration-[var(--dur-long)] ease-[var(--ease-in-out)]"
        style={{ transform: dark ? 'rotate(-180deg)' : 'rotate(0deg)', transformBox: 'view-box' }}
      >
        <path
          d="M120 67.5C149.25 67.5 172.5 90.75 172.5 120C172.5 149.25 149.25 172.5 120 172.5"
          fill="currentColor"
        />
        <path
          d="M120 67.5C90.75 67.5 67.5 90.75 67.5 120C67.5 149.25 90.75 172.5 120 172.5"
          fill="var(--color-paper)"
        />
      </g>
      <path
        className="origin-center transition-transform duration-[var(--dur-long)] ease-[var(--ease-in-out)]"
        style={{ transform: dark ? 'rotate(180deg)' : 'rotate(0deg)', transformBox: 'view-box' }}
        d="M120 3.75C55.5 3.75 3.75 55.5 3.75 120C3.75 184.5 55.5 236.25 120 236.25C184.5 236.25 236.25 184.5 236.25 120C236.25 55.5 184.5 3.75 120 3.75ZM120 214.5V172.5C90.75 172.5 67.5 149.25 67.5 120C67.5 90.75 90.75 67.5 120 67.5V25.5C172.5 25.5 214.5 67.5 214.5 120C214.5 172.5 172.5 214.5 120 214.5Z"
        fill="currentColor"
      />
    </svg>
  );
}
