import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';

/** Full-screen layout for setup, unlock and recovery: no navigation, one task. */
export function SecurityLayout({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="pt-safe pb-safe mx-auto grid min-h-dvh w-full max-w-[var(--form-max)] content-start gap-8 px-[var(--screen-pad)] py-10">
      <header className="grid justify-items-center gap-4 text-center">
        <span
          className="grid size-14 place-items-center rounded-[16px] bg-accent text-accent-ink"
          aria-hidden="true"
        >
          <Lock className="size-6" />
        </span>
        <h1 className="text-lg">{title}</h1>
        {intro ? <div className="max-w-[40ch] text-muted">{intro}</div> : null}
      </header>
      {children}
    </main>
  );
}
