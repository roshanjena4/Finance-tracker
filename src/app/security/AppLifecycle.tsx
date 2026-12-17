import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { PrivacyCover } from '@/components/security/PrivacyCover';
import { shouldLockOnReturn } from '@/domain/security/auto-lock';
import { useSecurity } from './security-context';

/**
 * Shows the privacy cover while the app is in the background and locks it on return after the
 * chosen auto-lock time (Settings › Security; Immediately, 30 s, 1 min or 5 min). On Android, FLAG_SECURE additionally keeps screenshots
 * and the recent-apps preview blank.
 */
export function AppLifecycle() {
  const { status, lock, service } = useSecurity();
  const [covered, setCovered] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef(status);
  const lockRef = useRef(lock);
  const serviceRef = useRef(service);
  useEffect(() => {
    statusRef.current = status;
    lockRef.current = lock;
    serviceRef.current = service;
  }, [status, lock, service]);

  useEffect(() => {
    const onChange = (active: boolean) => {
      if (!active) {
        backgroundedAt.current = Date.now();
        setCovered(true);
        // Lock (and close the database) after the chosen time even if the person never comes back.
        // Android may pause timers in the background; the check on return below still applies then.
        const after = serviceRef.current.autoLockAfterMs;
        if (after === 0) {
          if (statusRef.current.kind === 'unlocked') void lockRef.current();
          return;
        }
        timer.current = setTimeout(() => {
          if (statusRef.current.kind === 'unlocked') void lockRef.current();
        }, after);
        return;
      }
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const lockNow = shouldLockOnReturn(
        backgroundedAt.current,
        Date.now(),
        serviceRef.current.autoLockAfterMs,
      );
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
