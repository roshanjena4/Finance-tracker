import { CircleAlert } from 'lucide-react';

/** Shown when the app cannot start safely. It never falls back to unencrypted storage. */
export function BootError({ message, details }: { message: string; details?: string | undefined }) {
  return (
    <main className="pt-safe mx-auto grid min-h-dvh max-w-[var(--form-max)] content-center justify-items-start gap-3 px-[var(--screen-pad)]">
      <CircleAlert className="size-8 text-error" aria-hidden="true" />
      <h1 className="text-lg">The app could not start</h1>
      <p className="text-muted">{message}</p>
      <p className="text-muted">Your data has not been changed. Close the app and open it again.</p>
      {details ? <ErrorDetails details={details} /> : null}
    </main>
  );
}

/** Technical error text, shown only in test builds (see error-details.ts). */
export function ErrorDetails({ details }: { details: string }) {
  return (
    <pre className="w-full overflow-x-auto rounded-inner bg-paper-3 p-3 text-xs wrap-break-word whitespace-pre-wrap select-text">
      {details}
    </pre>
  );
}
