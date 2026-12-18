import { assertPostable, reversalLines } from '@/domain/accounting/journal';
import {
  SUBTYPES_BY_TYPE,
  type AccountSubtype,
  type AccountType,
  type JournalDraft,
  type LedgerAccountId,
  type LedgerDate,
} from '@/domain/accounting/types';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AuditLogRepository } from '@/infrastructure/database/repositories/audit-log-repository';
import {
  LedgerRepository,
  type JournalEntry,
  type LedgerAccount,
} from '@/infrastructure/database/repositories/ledger-repository';
import { BalanceGuard, type GuardedChange } from './balance-guard';

export class AccountingError extends Error {
  constructor(
    message: string,
    readonly reason:
      | 'not-found'
      | 'not-posted'
      | 'already-reversed'
      | 'is-reversal'
      | 'inactive-account'
      | 'invalid-account',
  ) {
    super(message);
    this.name = 'AccountingError';
  }
}

export interface NewLedgerAccount {
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
}

/** The system accounts created by migration 2. */
export const SYSTEM_ACCOUNTS = {
  openingBalances: 'equity:opening-balances',
  income: 'income:general',
  expenses: 'expense:general',
} as const;

/**
 * Writes to the ledger (MASTER_REQUIREMENTS §17, §21). Every operation is one database
 * transaction: it either completes entirely or leaves no trace. Posted entries are never changed;
 * deleting means reversing (dated on the original date) and editing means reversing and posting a
 * corrected entry linked to the original (product decisions, 14 December 2026).
 */
export class AccountingService {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  async createAccount(input: NewLedgerAccount): Promise<LedgerAccountId> {
    return this.db.transaction((tx) => this.createAccountIn(tx, input));
  }

  /** Creates a ledger account inside a transaction the caller already holds. */
  async createAccountIn(tx: SqlExecutor, input: NewLedgerAccount): Promise<LedgerAccountId> {
    if (!SUBTYPES_BY_TYPE[input.type].includes(input.subtype)) {
      throw new AccountingError('That kind of account does not fit its type.', 'invalid-account');
    }
    const now = this.iso();
    const id = await new LedgerRepository(tx).createAccount({ ...input, now });
    await new AuditLogRepository(tx).append('ledger.account_created', now, {
      type: 'ledger_account',
      id: String(id),
    });
    return id;
  }

  async accountByCode(code: string): Promise<LedgerAccount> {
    const account = await new LedgerRepository(this.db).getAccountByCode(code);
    if (!account) throw new AccountingError(`Ledger account ${code} does not exist.`, 'not-found');
    return account;
  }

  async getEntry(id: number): Promise<JournalEntry | null> {
    return new LedgerRepository(this.db).getEntry(id);
  }

  /** Validates, inserts and posts an entry. Returns its id. */
  async post(draft: JournalDraft): Promise<number> {
    assertPostable(draft);
    return this.db.transaction((tx) => this.postChecked(tx, draft));
  }

  /**
   * Cancels a posted entry with an exact opposite entry, dated on the original date so the
   * original period reads as if the entry never happened. Returns the reversal's id.
   */
  async reverse(entryId: number, description?: string): Promise<number> {
    return this.db.transaction((tx) => this.reverseChecked(tx, entryId, description));
  }

  /**
   * Edits a posted entry: reverses it and posts the corrected entry, linked to the original,
   * in one transaction. Returns the corrected entry's id.
   */
  async replace(entryId: number, corrected: JournalDraft): Promise<number> {
    assertPostable(corrected);
    return this.db.transaction((tx) => this.replaceIn(tx, entryId, corrected));
  }

  private async assertAccountsUsable(ledger: LedgerRepository, draft: JournalDraft): Promise<void> {
    for (const id of new Set(draft.lines.map((l) => l.accountId))) {
      const account = await ledger.getAccount(id);
      if (!account) throw new AccountingError('A ledger account in this entry does not exist.', 'not-found');
      if (!account.isActive) throw new AccountingError(`${account.name} is inactive.`, 'inactive-account');
    }
  }

  /** Posts inside a transaction the caller already holds (for services that save more alongside). */
  async postIn(tx: SqlExecutor, draft: JournalDraft): Promise<number> {
    assertPostable(draft);
    return this.postChecked(tx, draft);
  }

  /** Reverses inside a transaction the caller already holds. */
  async reverseIn(tx: SqlExecutor, entryId: number, description?: string): Promise<number> {
    return this.reverseChecked(tx, entryId, description);
  }

  /** Replaces inside a transaction the caller already holds. Returns the corrected entry's id. */
  async replaceIn(tx: SqlExecutor, entryId: number, corrected: JournalDraft): Promise<number> {
    assertPostable(corrected);
    const original = await new LedgerRepository(tx).getEntry(entryId);
    const accounts = [...corrected.lines, ...(original?.lines ?? [])].map((l) => l.accountId);
    const from = original && original.date < corrected.date ? original.date : corrected.date;
    const exempt = corrected.kind === 'opening_balance';
    return this.checked(tx, exempt ? [] : accounts, from, 'post', async () => {
      await this.reverseWithin(tx, entryId, 'Replaced by a corrected entry');
      const newId = await this.postWithin(tx, corrected, { replacesEntryId: entryId });
      await new AuditLogRepository(tx).append(
        'ledger.entry_replaced',
        this.iso(),
        { type: 'journal_entry', id: String(entryId) },
        {
          replacement: newId,
        },
      );
      return newId;
    });
  }

  /**
   * Runs a ledger change and refuses it, before it commits, if it leaves an account without the
   * money or credit it needs (see BalanceGuard). Opening balances are never refused.
   */
  private async checked<T>(
    tx: SqlExecutor,
    accountIds: readonly LedgerAccountId[],
    from: LedgerDate,
    change: GuardedChange,
    run: () => Promise<T>,
  ): Promise<T> {
    if (accountIds.length === 0) return run();
    const guard = await BalanceGuard.start(tx, accountIds, from, change);
    const result = await run();
    await guard.finish();
    return result;
  }

  private async postChecked(tx: SqlExecutor, draft: JournalDraft): Promise<number> {
    const accounts = draft.kind === 'opening_balance' ? [] : draft.lines.map((l) => l.accountId);
    return this.checked(tx, accounts, draft.date, 'post', () => this.postWithin(tx, draft, {}));
  }

  private async reverseChecked(tx: SqlExecutor, entryId: number, description?: string): Promise<number> {
    const original = await new LedgerRepository(tx).getEntry(entryId);
    const accounts =
      !original || original.kind === 'opening_balance' ? [] : original.lines.map((l) => l.accountId);
    return this.checked(tx, accounts, original?.date ?? '0000-01-01', 'delete', () =>
      this.reverseWithin(tx, entryId, description),
    );
  }

  private async postWithin(
    tx: SqlExecutor,
    draft: JournalDraft,
    links: { replacesEntryId?: number },
  ): Promise<number> {
    const ledger = new LedgerRepository(tx);
    await this.assertAccountsUsable(ledger, draft);
    const now = this.iso();
    const id = await ledger.insertDraft({
      date: draft.date,
      kind: draft.kind,
      description: draft.description ?? null,
      reversesEntryId: null,
      replacesEntryId: links.replacesEntryId ?? null,
      relatedEntryId: draft.relatedEntryId ?? null,
      now,
    });
    await ledger.insertLines(id, draft.lines);
    await ledger.post(id, now);
    await new AuditLogRepository(tx).append(
      'ledger.entry_posted',
      now,
      { type: 'journal_entry', id: String(id) },
      {
        kind: draft.kind,
      },
    );
    return id;
  }

  private async reverseWithin(tx: SqlExecutor, entryId: number, description?: string): Promise<number> {
    const ledger = new LedgerRepository(tx);
    const original = await ledger.getEntry(entryId);
    if (!original) throw new AccountingError('That entry does not exist.', 'not-found');
    if (original.status !== 'posted')
      throw new AccountingError('Only posted entries can be reversed.', 'not-posted');
    if (original.kind === 'reversal')
      throw new AccountingError('A reversal cannot itself be reversed.', 'is-reversal');
    if ((await ledger.reversalOf(entryId)) !== null) {
      throw new AccountingError('This entry has already been reversed.', 'already-reversed');
    }
    const now = this.iso();
    const id = await ledger.insertDraft({
      date: original.date,
      kind: 'reversal',
      description: description ?? null,
      reversesEntryId: entryId,
      replacesEntryId: null,
      relatedEntryId: null,
      now,
    });
    // Reversals may touch inactive accounts: cancelling history must always be possible.
    await ledger.insertLines(id, reversalLines(original.lines));
    await ledger.post(id, now);
    await new AuditLogRepository(tx).append(
      'ledger.entry_reversed',
      now,
      { type: 'journal_entry', id: String(entryId) },
      {
        reversal: id,
      },
    );
    return id;
  }
}

export type { LedgerDate };
