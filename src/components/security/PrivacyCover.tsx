import { Lock } from 'lucide-react';

/** Covers the screen while the app is in the background: the app mark only, no figures. */
export function PrivacyCover() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[var(--z-tooltip)] grid place-items-center content-center gap-3 bg-paper text-muted"
    >
      <span className="grid size-14 place-items-center rounded-[16px] bg-accent text-accent-ink">
        <Lock className="size-6" />
      </span>
      <p>Locked</p>
    </div>
  );
}
