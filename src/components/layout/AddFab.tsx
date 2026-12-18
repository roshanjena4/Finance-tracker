import { Plus } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

const fabClass =
  'fixed bottom-[calc(var(--nav-offset,var(--navbar-h))+env(safe-area-inset-bottom,0px)+var(--space-md))] right-[var(--screen-pad)] z-[var(--z-raised)] grid size-[var(--fab-h)] place-items-center rounded-pill bg-accent text-accent-ink shadow-[var(--edge-lit),var(--shadow-fab)] transition-[background-color,transform] duration-[var(--dur-short)] hover:bg-accent-hi active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus wide:bottom-[var(--space-lg)]';

/**
 * The Add button (UI_DESIGN_GUIDELINES §18): one round "+" everywhere (owner's decision,
 * December 2026: icon only). Each screen places its own, so it adds what that screen is about;
 * `label` says what, for screen readers and as the tooltip. Where a screen can add several kinds
 * of thing, it opens a sheet to choose.
 */
export type AddFabProps =
  { label: string; to: string; onClick?: never } | { label: string; onClick: () => void; to?: never };

/**
 * Rendered straight into <body>: a fixed element inside a transformed or filtered ancestor (page
 * slide-ins, squircle surfaces) is positioned against that ancestor instead of the screen, which made
 * the button appear near the top while a page loaded and then jump down. In <body> it is in its final
 * place from the first frame. --nav-offset (set on <html> by the shell) lifts it above the bottom bar.
 */
export function AddFab(props: AddFabProps) {
  const icon = <Plus className="size-7" aria-hidden="true" />;
  const button =
    props.to !== undefined ? (
      <Link to={props.to} aria-label={props.label} title={props.label} className={fabClass}>
        {icon}
      </Link>
    ) : (
      <button
        type="button"
        onClick={props.onClick}
        aria-label={props.label}
        title={props.label}
        className={fabClass}
      >
        {icon}
      </button>
    );
  return createPortal(button, document.body);
}
