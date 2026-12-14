import type { ReactNode } from 'react';
import { FinanceProvider } from '@/app/data/FinanceProvider';
import { SecurityProvider } from '@/app/security/SecurityProvider';
import { SnackbarProvider } from '@/components/common/SnackbarProvider';
import type { SecurityService } from '@/services/security-service';

/** The providers the app has once unlocked: security, services and the snackbar. */
export function UnlockedSecurity({ service, children }: { service: SecurityService; children: ReactNode }) {
  return (
    <SecurityProvider service={service} initialStatus={{ kind: 'unlocked', recoveryKeyPending: false }}>
      <FinanceProvider>
        <SnackbarProvider>{children}</SnackbarProvider>
      </FinanceProvider>
    </SecurityProvider>
  );
}
