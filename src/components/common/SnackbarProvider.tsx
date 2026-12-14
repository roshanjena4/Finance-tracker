import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { SnackbarContext, type SnackbarMessage } from './snackbar-context';

const DURATION_MS = 5000;

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<(SnackbarMessage & { key: number }) | null>(null);
  const show = useCallback((next: SnackbarMessage) => {
    setMessage({ ...next, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => {
      setMessage(null);
    }, DURATION_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message]);

  return (
    <SnackbarContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--navbar-h)+env(safe-area-inset-bottom,0px)+var(--space-md))] z-[var(--z-toast)] flex justify-center px-[var(--screen-pad)] wide:bottom-[var(--space-lg)]"
      >
        {message ? (
          <div
            key={message.key}
            className="pointer-events-auto flex min-h-[var(--row-1)] w-full max-w-[var(--list-max)] items-center justify-between gap-4 rounded-inner bg-ink pl-4 pr-1 text-sm text-paper"
          >
            <span>{message.text}</span>
            {message.action ? (
              <button
                type="button"
                className="min-h-[var(--touch)] rounded-pill px-3 font-semibold text-snackbar-action focus-visible:outline-2 focus-visible:outline-focus"
                onClick={() => {
                  message.action?.onAction();
                  setMessage(null);
                }}
              >
                {message.action.label}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </SnackbarContext.Provider>
  );
}
