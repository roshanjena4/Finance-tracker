import { openingBalanceEntry } from '@/domain/accounting/posting-rules';
import { isLedgerDate } from '@/domain/accounting/journal';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { AccountKind, BankAccountType } from '@/domain/transactions/types';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import {
  AccountRepository,
  type AccountRecord,
} from '@/infrastructure/database/repositories/account-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { AccountBalanceService } from './account-balance-service';
import { AccountingService, SYSTEM_ACCOUNTS } from './accounting-service';

export interface AccountInput {
  kind: AccountKind;
  name: string;
  bankName?: string | undefined;
  accountType: BankAccountType | 'cash';
  identifier?: string | undefined;
  /** Signed paise: negative for an overdrawn start. */
  openingBalance: number;
  openingDate: string;
  notes?: string | undefined;
}

export class AccountError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'name-taken' | 'invalid',
  ) {
    super(message);
    this.name = 'AccountError';
  }
}

export interface AccountWithBalance extends AccountRecord {
  balance: number;
}

const clean = (v: string | undefined): string | null => {
  const t = v?.trim();
  if (!t) return null;
  return t;
};

/**
 * Bank and cash accounts (MASTER_REQUIREMENTS §6). Each has its own ledger account; the opening
 * balance is a posted ledger entry, so balances always come from the ledger.
 */
export class AccountService {
  private readonly accounting: AccountingService;

  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.accounting = new AccountingService(db, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private validate(input: AccountInput): void {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 60)
      throw new AccountError('Enter an account name up to 60 characters.', 'invalid');
    if (input.kind === 'bank') {
      if (!clean(input.bankName)) throw new AccountError('Enter the bank name.', 'invalid');
      if (input.accountType === 'cash') throw new AccountError('Choose a bank account type.', 'invalid');
    } else if (input.accountType !== 'cash') {
      throw new AccountError('A cash account has the cash type.', 'invalid');
    }
    if (!Number.isSafeInteger(input.openingBalance) || Math.abs(input.openingBalance) > MAX_ABS_PAISE) {
      throw new AccountError('Enter a valid opening balance.', 'invalid');
    }
    if (!isLedgerDate(input.openingDate)) throw new AccountError('Choose a valid opening date.', 'invalid');
    if ((input.identifier?.length ?? 0) > 40 || (input.notes?.length ?? 0) > 500) {
      throw new AccountError('Shorten the text.', 'invalid');
    }
  }

  private async openingDraft(tx: SqlExecutor, ledgerAccountId: number, input: AccountInput) {
    const opening = await new LedgerRepository(tx).getAccountByCode(SYSTEM_ACCOUNTS.openingBalances);
    if (!opening) throw new Error('The opening balances account is missing.');
    return openingBalanceEntry({
      date: input.openingDate,
      account: ledgerAccountId,
      openingEquity: opening.id,
      amount: input.openingBalance,
      description: `Opening balance: ${input.name.trim()}`,
    });
  }

  async create(input: AccountInput): Promise<number> {
    this.validate(input);
    return this.db.transaction(async (tx) => {
      const accounts = new AccountRepository(tx);
      if (await accounts.nameTaken(input.name))
        throw new AccountError('You already have an account with this name.', 'name-taken');
      const ledgerAccountId = await this.accounting.createAccountIn(tx, {
        code: `asset:account:${globalThis.crypto.randomUUID()}`,
        name: input.name.trim(),
        type: 'asset',
        subtype: input.kind,
      });
      const openingEntryId =
        input.openingBalance !== 0
          ? await this.accounting.postIn(tx, await this.openingDraft(tx, ledgerAccountId, input))
          : null;
      return accounts.insert({
        kind: input.kind,
        name: input.name.trim(),
        bankName: input.kind === 'bank' ? clean(input.bankName) : null,
        accountType: input.accountType,
        identifier: clean(input.identifier),
        openingBalance: input.openingBalance,
        openingDate: input.openingDate,
        notes: clean(input.notes),
        ledgerAccountId,
        openingEntryId,
        now: this.iso(),
      });
    });
  }

  /** Edits details; a changed opening balance or date replaces the opening ledger entry. */
  async update(id: number, input: Omit<AccountInput, 'kind'>): Promise<void> {
    await this.db.transaction(async (tx) => {
      const accounts = new AccountRepository(tx);
      const current = await accounts.get(id);
      if (!current) throw new AccountError('This account no longer exists.', 'not-found');
      const full: AccountInput = { ...input, kind: current.kind };
      this.validate(full);
      if (await accounts.nameTaken(input.name, id))
        throw new AccountError('You already have an account with this name.', 'name-taken');
      const now = this.iso();
      await new LedgerRepository(tx).rename(current.ledgerAccountId, input.name.trim(), now);

      let openingEntryId = current.openingEntryId;
      const openingChanged =
        input.openingBalance !== current.openingBalance || input.openingDate !== current.openingDate;
      if (openingChanged) {
        if (current.openingEntryId !== null && input.openingBalance !== 0) {
          openingEntryId = await this.accounting.replaceIn(
            tx,
            current.openingEntryId,
            await this.openingDraft(tx, current.ledgerAccountId, full),
          );
        } else if (current.openingEntryId !== null) {
          await this.accounting.reverseIn(tx, current.openingEntryId, 'Opening balance removed');
          openingEntryId = null;
        } else if (input.openingBalance !== 0) {
          openingEntryId = await this.accounting.postIn(
            tx,
            await this.openingDraft(tx, current.ledgerAccountId, full),
          );
        }
      }
      await accounts.update(id, {
        name: input.name.trim(),
        bankName: current.kind === 'bank' ? clean(input.bankName) : null,
        accountType: input.accountType,
        identifier: clean(input.identifier),
        openingBalance: input.openingBalance,
        openingDate: input.openingDate,
        notes: clean(input.notes),
        openingEntryId,
        now,
      });
    });
  }

  /** Archived accounts keep their history and balance but take no new transactions. */
  async setActive(id: number, active: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const accounts = new AccountRepository(tx);
      const current = await accounts.get(id);
      if (!current) throw new AccountError('This account no longer exists.', 'not-found');
      const now = this.iso();
      await accounts.setActive(id, active, now);
      await new LedgerRepository(tx).setActive(current.ledgerAccountId, active, now);
    });
  }

  async get(id: number): Promise<AccountWithBalance | null> {
    const account = await new AccountRepository(this.db).get(id);
    if (!account) return null;
    return { ...account, balance: await new AccountBalanceService(this.db).balance(account.ledgerAccountId) };
  }

  async list(): Promise<AccountWithBalance[]> {
    const balances = new AccountBalanceService(this.db);
    const accounts = await new AccountRepository(this.db).list();
    const result: AccountWithBalance[] = [];
    for (const account of accounts)
      result.push({ ...account, balance: await balances.balance(account.ledgerAccountId) });
    return result;
  }
}
