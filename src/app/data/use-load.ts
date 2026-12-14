import { useEffect, useState } from 'react';
import { useFinance, type FinanceServices } from './finance-context';

export type LoadState<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/**
 * Loads data from the services and reloads it after any change (and when `deps` change).
 * Errors are reduced to a state; details never reach the screen.
 */
export function useLoad<T>(
  load: (services: FinanceServices) => Promise<T>,
  deps: readonly unknown[],
): LoadState<T> & { retry: () => void } {
  const { services, version } = useFinance();
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    load(services).then(
      (data) => {
        if (live) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (live) setState({ status: 'error' });
        console.error('Load failed', error instanceof Error ? error.name : 'unknown');
      },
    );
    return () => {
      live = false;
    };
    // `load` is recreated each render; `deps` lists what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, version, attempt, ...deps]);

  return {
    ...state,
    retry: () => {
      setState({ status: 'loading' });
      setAttempt((a) => a + 1);
    },
  };
}
