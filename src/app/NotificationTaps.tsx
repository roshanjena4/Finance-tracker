import { useEffect, useRef } from 'react';
import { useSecurity } from './security/security-context';

/**
 * Opens the screen of a tapped notification. The tap may come before the app is unlocked (it can
 * even start the app), so it is held and followed once the person unlocks; the PIN always comes
 * first. Only the app's own screens are opened.
 */
export function NotificationTaps({ open }: { open: (to: string) => void }) {
  const { service, status } = useSecurity();
  const pending = useRef<string | null>(null);
  const unlocked = status.kind === 'unlocked' && !status.recoveryKeyPending;
  const unlockedRef = useRef(unlocked);

  useEffect(() => {
    unlockedRef.current = unlocked;
    if (unlocked && pending.current) {
      const to = pending.current;
      pending.current = null;
      open(to);
    }
  }, [unlocked, open]);

  useEffect(
    () =>
      service.notifications.onTap((to) => {
        if (unlockedRef.current) open(to);
        else pending.current = to;
      }),
    [service, open],
  );
  return null;
}
