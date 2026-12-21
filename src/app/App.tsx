import { useCallback, useState } from 'react';
import { RouterProvider } from 'react-router';
import { DevelopmentBanner } from '@/components/common/DevelopmentBanner';
import { SnackbarProvider } from '@/components/common/SnackbarProvider';
import { FinanceProvider } from './data/FinanceProvider';
import { SecurityGate } from '@/features/security/SecurityGate';
import type { SecurityService, SecurityStatus } from '@/services/security-service';
import type { AppStore } from '@/store/store';
import { SquircleFilter } from '@/components/ui/skiper/SquircleFilter';
import { AppProviders } from './providers/AppProviders';
import { NotificationTaps } from './NotificationTaps';
import { createAppRouter } from './router';
import { AppLifecycle } from './security/AppLifecycle';
import { SecurityProvider } from './security/SecurityProvider';

export function App({
  store,
  security,
  initialStatus,
}: {
  store: AppStore;
  security: SecurityService;
  initialStatus: SecurityStatus;
}) {
  const [router] = useState(createAppRouter);
  const openScreen = useCallback(
    (to: string) => {
      void router.navigate(to);
    },
    [router],
  );
  return (
    <AppProviders store={store}>
      <SquircleFilter />
      <SecurityProvider service={security} initialStatus={initialStatus}>
        {security.isDevelopmentPlatform ? <DevelopmentBanner /> : null}
        <SecurityGate>
          <FinanceProvider>
            <SnackbarProvider>
              <RouterProvider router={router} />
            </SnackbarProvider>
          </FinanceProvider>
        </SecurityGate>
        <AppLifecycle />
        <NotificationTaps open={openScreen} />
      </SecurityProvider>
    </AppProviders>
  );
}
