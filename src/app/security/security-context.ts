import { createContext, useContext } from 'react';
import type { SecurityService, SecurityStatus } from '@/services/security-service';

export interface SecurityContextValue {
  service: SecurityService;
  status: SecurityStatus;
  /** Re-reads the status from the service (after unlock, setup, recovery…). */
  refresh: () => Promise<void>;
  lock: () => Promise<void>;
  /** The recovery key from setup, held only in memory until it is confirmed. */
  freshRecoveryKey: string[] | null;
  setFreshRecoveryKey: (groups: string[] | null) => void;
}

export const SecurityContext = createContext<SecurityContextValue | null>(null);

export function useSecurity(): SecurityContextValue {
  const value = useContext(SecurityContext);
  if (!value) throw new Error('useSecurity must be used inside SecurityProvider.');
  return value;
}
