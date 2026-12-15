import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '@/utils/cn';

const fabClass =
  'fixed bottom-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px)+var(--space-md))] right-[var(--screen-pad)] z-[var(--z-raised)] inline-flex min-h-[var(--fab-h)] items-center gap-2 rounded-pill bg-accent pl-4 pr-6 font-semibold text-accent-ink shadow-[var(--edge-lit),var(--shadow-fab)] transition-[background-color,transform] duration-[var(--dur-short)] hover:bg-accent-hi active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus wide:bottom-[var(--space-lg)]';

/**
 * The Add pill (UI_DESIGN_GUIDELINES §18). Each tab places its own, so it always adds the thing
 * that tab is about: a transaction on Home and Transactions, an account, card or loan on Accounts
 * (following the open section), an investment on Investments. The label names it.
 */
export type AddFabProps =
  { label: string; to: string; onClick?: never } | { label: string; onClick: () => void; to?: never };

export function AddFab(props: AddFabProps) {
  const content = (
    <>
      <Plus className="size-6" aria-hidden="true" />
      {props.label}
    </>
  );
  if (props.to !== undefined) {
    return (
      <Link to={props.to} className={cn(fabClass)}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={props.onClick} className={cn(fabClass)}>
      {content}
    </button>
  );
}
