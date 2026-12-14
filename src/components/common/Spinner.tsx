import { cn } from '@/utils/cn';

/** A small loader. It keeps spinning under reduced motion (it signals work, not decoration). */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'keep-motion inline-block size-4 shrink-0 animate-spin rounded-pill border-2 border-current border-r-transparent',
        className,
      )}
    />
  );
}
