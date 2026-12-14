import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState';

/**
 * Shown on a destination whose feature has not been built yet. It says so plainly rather than
 * showing sample data (MASTER_REQUIREMENTS §26: no dummy functionality presented as complete).
 */
export function NotBuiltYet({ icon, what, phase }: { icon: ReactNode; what: string; phase: string }) {
  return (
    <EmptyState icon={icon} title={`${what} are not built yet`}>
      <p>They arrive in {phase} of the build plan. Nothing is stored on this screen yet.</p>
    </EmptyState>
  );
}
