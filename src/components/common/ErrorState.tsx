import { CircleAlert } from 'lucide-react';
import { Button } from './Button';

/** What broke and what to do. Never shows raw error details (they may be sensitive). */
export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <section role="alert" className="grid justify-items-start gap-3 py-6">
      <CircleAlert className="size-8 text-error" aria-hidden="true" />
      <h2 className="text-base">{title}</h2>
      <p className="max-w-[40ch] text-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="compact" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </section>
  );
}
