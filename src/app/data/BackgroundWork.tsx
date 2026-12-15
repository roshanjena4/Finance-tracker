import { useEffect, useRef } from 'react';
import { todayLocal } from '@/utils/dates';
import { useFinance } from './finance-context';

/**
 * Work that follows the data rather than a screen, run while the app is unlocked:
 * - on unlock, creates pending entries for recurring rules that have fallen due (§13) and removes
 *   any export left in the temporary folder;
 * - after any change, notifies budget crossings once and reschedules device notifications.
 * Failures are logged by name only and never block the app; the next change retries.
 */
export function BackgroundWork() {
  const { services, version, changed } = useFinance();
  const generated = useRef(false);

  useEffect(() => {
    if (generated.current) return;
    generated.current = true;
    services.exports.clearTemporary().catch((error: unknown) => {
      // Not fatal, but a leftover plaintext export must not go unnoticed; the next export retries.
      console.warn('Temporary exports could not be cleared', error instanceof Error ? error.name : 'unknown');
    });
    services.recurring.generate(todayLocal()).then(
      (created) => {
        if (created > 0) changed();
      },
      (error: unknown) => {
        console.error('Recurring generation failed', error instanceof Error ? error.name : 'unknown');
      },
    );
  }, [services, changed]);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      const today = todayLocal();
      void (async () => {
        try {
          await services.notifications.checkBudgets(today);
          if (live) await services.notifications.sync(today);
        } catch (error) {
          console.error('Notification sync failed', error instanceof Error ? error.name : 'unknown');
        }
      })();
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [services, version]);

  return null;
}
