import type { ReactNode } from 'react';

/** What is empty, why it matters, and at most one action. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="grid justify-items-start gap-3 py-6">
      <span className="text-muted [&>svg]:size-8" aria-hidden="true">
        {icon}
      </span>
      <h2 className="text-base">{title}</h2>
      {children ? <div className="max-w-[40ch] text-muted">{children}</div> : null}
      {action}
    </section>
  );
}
