import type { SqlExecutor } from '../driver';
import { readInteger, readNullableString, readString } from '../rows';

/**
 * Security events recorded in Phase 2. Details never contain PINs, keys or amounts
 * (MASTER_REQUIREMENTS §23: no sensitive data in logs).
 */
export type AuditEventType =
  | 'security.setup_completed'
  | 'security.recovery_key_confirmed'
  | 'security.unlock_failed'
  | 'security.lockout_started'
  | 'security.pin_changed'
  | 'security.pin_reset_with_recovery_key'
  | 'security.key_restored_with_recovery_key'
  | 'ledger.account_created'
  | 'ledger.entry_posted'
  | 'ledger.entry_reversed'
  | 'ledger.entry_replaced'
  | 'attachment.stored'
  | 'attachment.deleted'
  | 'backup.created'
  | 'backup.restored'
  | 'backup.restore_failed';

export interface AuditEntry {
  id: number;
  occurredAt: string;
  eventType: string;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
}

export class AuditLogRepository {
  constructor(private readonly db: SqlExecutor) {}

  async append(
    eventType: AuditEventType,
    now: string,
    entity?: { type: string; id: string },
    details?: Record<string, string | number | boolean>,
  ): Promise<void> {
    await this.db.run(
      'INSERT INTO audit_logs (occurred_at, event_type, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [now, eventType, entity?.type ?? null, entity?.id ?? null, details ? JSON.stringify(details) : null],
    );
  }

  async recent(limit = 50): Promise<AuditEntry[]> {
    const rows = await this.db.query(
      'SELECT id, occurred_at, event_type, entity_type, entity_id, details FROM audit_logs ORDER BY id DESC LIMIT ?',
      [limit],
    );
    return rows.map((row) => ({
      id: readInteger(row, 'id'),
      occurredAt: readString(row, 'occurred_at'),
      eventType: readString(row, 'event_type'),
      entityType: readNullableString(row, 'entity_type'),
      entityId: readNullableString(row, 'entity_id'),
      details: readNullableString(row, 'details'),
    }));
  }
}
