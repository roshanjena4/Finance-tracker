import { migration0001 } from './0001-security-foundation';
import { migration0002 } from './0002-ledger';
import { migration0003 } from './0003-accounts-transactions';
import { migration0004 } from './0004-credit-cards';
import { migration0005 } from './0005-investments';
import { migration0006 } from './0006-budgets-recurring-reminders';
import { migration0007 } from './0007-backup-history';
import { migration0008 } from './0008-loans';
import { migration0009 } from './0009-lending';
import { migration0010 } from './0010-emi';
import type { Migration } from './types';

/** Every migration, in order. Append only. */
export const MIGRATIONS: readonly Migration[] = [
  migration0001,
  migration0002,
  migration0003,
  migration0004,
  migration0005,
  migration0006,
  migration0007,
  migration0008,
  migration0009,
  migration0010,
];
