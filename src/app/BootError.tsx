import { CircleAlert } from 'lucide-react';

/** Shown when the app cannot start safely. It never falls back to unencrypted storage. */
export function BootError({ message }: { message: string }) {
  return (
    <main className="pt-safe mx-auto grid min-h-dvh max-w-[var(--form-max)] content-center justify-items-start gap-3 px-[var(--screen-pad)]">
      <CircleAlert className="size-8 text-error" aria-hidden="true" />
      <h1 className="text-lg">The app could not start</h1>
      <p className="text-muted">{message}</p>
      <p className="text-muted">Your data has not been changed. Close the app and open it again.</p>
    </main>
  );
}
