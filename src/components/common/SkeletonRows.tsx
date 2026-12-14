/** Placeholder rows in the shape of a two-line list, shown while data loads. */
export function SkeletonRows({ count = 3, label = 'Loading' }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="grid min-h-[var(--row-2)] grid-cols-[40px_minmax(0,1fr)_72px] items-center gap-3"
        >
          <span className="size-10 animate-pulse rounded-pill bg-paper-3" />
          <span className="grid gap-2">
            <span className="h-3 animate-pulse rounded-pill bg-paper-3" />
            <span className="h-3 w-3/5 animate-pulse rounded-pill bg-paper-3" />
          </span>
          <span className="h-3 animate-pulse rounded-pill bg-paper-3" />
        </div>
      ))}
    </div>
  );
}
