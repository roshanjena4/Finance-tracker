import initSqlJs from 'sql.js';
import { createMemoryPlatform } from '@/infrastructure/platform/memory-platform';
import { SecurityService, type SecurityServiceOptions } from '@/services/security-service';

export const TEST_PIN = '482913';

/** A security service on the in-memory platform. PBKDF2 is lowered so tests stay fast. */
export async function createTestSecurity(options: SecurityServiceOptions = {}) {
  const platform = createMemoryPlatform(await initSqlJs());
  const service = new SecurityService(platform, { pinIterations: 1000, ...options });
  return { platform, service };
}

/** Set up, recovery key confirmed, unlocked. */
export async function createUnlockedSecurity() {
  const { service, platform } = await createTestSecurity();
  const { recoveryKeyGroups } = await service.setUp(TEST_PIN);
  await service.confirmRecoveryKeySaved();
  return { service, platform, recoveryKey: recoveryKeyGroups.join('') };
}
