import { ChevronRight, Clock } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';

/** The apricot "waiting for you" strip at the top of Transactions (UI_DESIGN_GUIDELINES §20). */
export function PendingStrip() {
  const count = useLoad((s) => s.recurring.pendingCount(), []);
  if (count.status !== 'ready' || count.data === 0) return null;
  const n = count.data;
  return (
    <Link
      to="/transactions/pending"
      className="flex min-h-[var(--row-1)] items-center gap-3 rounded-card bg-owed-tint px-4 py-3 text-owed-text transition-colors duration-[var(--dur-short)] hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <Clock className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {n === 1 ? '1 recurring entry to review' : `${String(n)} recurring entries to review`}
        </span>
        <span className="block text-sm">Not counted in balances or budgets until you confirm.</span>
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}
