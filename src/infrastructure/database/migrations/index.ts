import { migration0001 } from './0001-security-foundation';
import { migration0002 } from './0002-ledger';
import { migration0003 } from './0003-accounts-transactions';
import type { Migration } from './types';

/** Every migration, in order. Append only. */
export const MIGRATIONS: readonly Migration[] = [migration0001, migration0002, migration0003];
