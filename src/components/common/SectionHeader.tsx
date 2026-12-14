import type { ReactNode } from 'react';

export function SectionHeader({ title, id, action }: { title: string; id?: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-[var(--touch)] items-center justify-between gap-4">
      <h2 id={id} className="text-md">
        {title}
      </h2>
      {action}
    </div>
  );
}
