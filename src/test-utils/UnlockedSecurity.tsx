import type { ReactNode } from 'react';
import { SecurityProvider } from '@/app/security/SecurityProvider';
import type { SecurityService } from '@/services/security-service';

export function UnlockedSecurity({ service, children }: { service: SecurityService; children: ReactNode }) {
  return (
    <SecurityProvider service={service} initialStatus={{ kind: 'unlocked', recoveryKeyPending: false }}>
      {children}
    </SecurityProvider>
  );
}
