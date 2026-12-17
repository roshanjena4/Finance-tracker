import { useLoad } from '@/app/data/use-load';
import { todayLocal } from '@/utils/dates';

/** How many inbox items are urgent (overdue or due today), for the dot on the bell. */
export function useAlertCount(): number {
  const today = todayLocal();
  const inbox = useLoad(
    async (s) => (await s.notifications.inbox(today)).filter((i) => i.urgent).length,
    [today],
  );
  return inbox.status === 'ready' ? inbox.data : 0;
}
