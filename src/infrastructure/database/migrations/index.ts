import { migration0001 } from './0001-security-foundation';
import type { Migration } from './types';

/** Every migration, in order. Append only. */
export const MIGRATIONS: readonly Migration[] = [migration0001];
