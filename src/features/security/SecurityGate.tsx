import type { ReactNode } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { KeyLostScreen } from './KeyLostScreen';
import { LockScreen } from './LockScreen';
import { RecoveryKeySaveScreen } from './RecoveryKeySaveScreen';
import { SetupScreen } from './SetupScreen';

/** Shows the app only when it is unlocked and setup is complete. */
export function SecurityGate({ children }: { children: ReactNode }) {
  const { status } = useSecurity();
  switch (status.kind) {
    case 'needs-setup':
      return <SetupScreen />;
    case 'key-lost':
      return <KeyLostScreen />;
    case 'locked':
      return <LockScreen initialWaitMs={status.waitMs} />;
    case 'unlocked':
      return status.recoveryKeyPending ? <RecoveryKeySaveScreen /> : children;
  }
}
