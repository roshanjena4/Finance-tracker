import { Plus } from 'lucide-react';
import { Link } from 'react-router';

/** The Add pill (UI_DESIGN_GUIDELINES §18): opens the transaction form. */
export function AddFab() {
  return (
    <Link
      to="/transactions/new"
      className="fixed bottom-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px)+var(--space-md))] right-[var(--screen-pad)] z-[var(--z-raised)] inline-flex min-h-[var(--fab-h)] items-center gap-2 rounded-pill bg-accent pl-4 pr-6 font-semibold text-accent-ink shadow-[var(--edge-lit),var(--shadow-fab)] transition-[background-color,transform] duration-[var(--dur-short)] hover:bg-accent-hi active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus wide:bottom-[var(--space-lg)]"
    >
      <Plus className="size-6" aria-hidden="true" />
      Add
    </Link>
  );
}
