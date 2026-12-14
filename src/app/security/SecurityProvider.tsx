import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { SecurityService, SecurityStatus } from '@/services/security-service';
import { SecurityContext, type SecurityContextValue } from './security-context';

export function SecurityProvider({
  service,
  initialStatus,
  children,
}: {
  service: SecurityService;
  initialStatus: SecurityStatus;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<SecurityStatus>(initialStatus);
  const [freshRecoveryKey, setFreshRecoveryKey] = useState<string[] | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await service.status());
  }, [service]);

  const lock = useCallback(async () => {
    setFreshRecoveryKey(null);
    await service.lock();
    setStatus(await service.status());
  }, [service]);

  const value = useMemo<SecurityContextValue>(
    () => ({ service, status, refresh, lock, freshRecoveryKey, setFreshRecoveryKey }),
    [service, status, refresh, lock, freshRecoveryKey],
  );
  return <SecurityContext.Provider value={value}>{children}</SecurityContext.Provider>;
}
