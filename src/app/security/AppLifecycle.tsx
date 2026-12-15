import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { PrivacyCover } from '@/components/security/PrivacyCover';
import { AUTO_LOCK_AFTER_MS, shouldLockOnReturn } from '@/domain/security/auto-lock';
import { useSecurity } from './security-context';

/**
 * Shows the privacy cover while the app is in the background and locks it on return after
 * 30 seconds (MASTER_REQUIREMENTS §18). On Android, FLAG_SECURE additionally keeps screenshots
 * and the recent-apps preview blank.
 */
export function AppLifecycle() {
  const { status, lock } = useSecurity();
  const [covered, setCovered] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef(status);
  const lockRef = useRef(lock);
  useEffect(() => {
    statusRef.current = status;
    lockRef.current = lock;
  }, [status, lock]);

  useEffect(() => {
    const onChange = (active: boolean) => {
      if (!active) {
        backgroundedAt.current = Date.now();
        setCovered(true);
        // Lock (and close the database) after 30 s even if the person never comes back. Android
        // may pause timers in the background; the check on return below still applies then.
        timer.current = setTimeout(() => {
          if (statusRef.current.kind === 'unlocked') void lockRef.current();
        }, AUTO_LOCK_AFTER_MS);
        return;
      }
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const lockNow = shouldLockOnReturn(backgroundedAt.current, Date.now());
      backgroundedAt.current = null;
      if (lockNow && statusRef.current.kind === 'unlocked') {
        void lockRef.current().finally(() => {
          setCovered(false);
        });
      } else {
        setCovered(false);
      }
    };

    if (Capacitor.isNativePlatform()) {
      const listener = App.addListener('appStateChange', ({ isActive }) => {
        onChange(isActive);
      });
      return () => {
        void listener.then((handle) => handle.remove());
        if (timer.current !== null) clearTimeout(timer.current);
      };
    }
    const onVisibility = () => {
      onChange(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, []);

  return covered ? <PrivacyCover /> : null;
}
