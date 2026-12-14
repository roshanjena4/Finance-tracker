import { isLedgerDate } from '@/domain/accounting/journal';
import { openingBalanceEntry } from '@/domain/accounting/posting-rules';
import { rawFromNatural } from '@/domain/accounting/types';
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
  accountType: BankAccountType | 'cash' | 'credit_card';
  identifier?: string | undefined;
  /**
   * The balance as people read it, in paise: money held for bank and cash (negative when
   * overdrawn); the amount owed for a credit card (negative when the card is in credit).
   */
  openingBalance: number;
  openingDate: string;
  notes?: string | undefined;
  /** Credit cards only. */
  creditLimit?: number | undefined;
  statementDay?: number | undefined;
  dueDay?: number | undefined;
  paymentSourceAccountId?: number | null | undefined;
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
  /** As people read it: money held, or for a card the amount owed. */
  balance: number;
}

const clean = (v: string | undefined): string | null => {
  const t = v?.trim();
  if (!t) return null;
  return t;
};

const dayOk = (d: number | undefined): d is number =>
  d !== undefined && Number.isSafeInteger(d) && d >= 1 && d <= 31;

/**
 * Bank, cash and credit card accounts (MASTER_REQUIREMENTS §6, §10). Each has its own ledger
 * account (an asset, or a liability for a card); the opening balance is a posted ledger entry, so
 * balances always come from the ledger. A credit limit is never money and never posted.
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

  private async validate(tx: SqlExecutor, input: AccountInput, selfId?: number): Promise<void> {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 60)
      throw new AccountError('Enter an account name up to 60 characters.', 'invalid');
    if (input.kind === 'bank' || input.kind === 'credit_card') {
      if (!clean(input.bankName)) throw new AccountError('Enter the bank name.', 'invalid');
    }
    const expectedType = input.kind === 'cash' ? 'cash' : input.kind === 'credit_card' ? 'credit_card' : null;
    if (
      expectedType !== null
        ? input.accountType !== expectedType
        : input.accountType === 'cash' || input.accountType === 'credit_card'
    ) {
      throw new AccountError('Choose a valid account type.', 'invalid');
    }
    if (!Number.isSafeInteger(input.openingBalance) || Math.abs(input.openingBalance) > MAX_ABS_PAISE) {
      throw new AccountError('Enter a valid opening balance.', 'invalid');
    }
    if (!isLedgerDate(input.openingDate)) throw new AccountError('Choose a valid opening date.', 'invalid');
    if ((input.identifier?.length ?? 0) > 40 || (input.notes?.length ?? 0) > 500) {
      throw new AccountError('Shorten the text.', 'invalid');
    }
    if (input.kind === 'credit_card') {
      const limit = input.creditLimit;
      if (limit === undefined || !Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_ABS_PAISE) {
        throw new AccountError('Enter the credit limit.', 'invalid');
      }
      if (!dayOk(input.statementDay))
        throw new AccountError('Choose the statement day (1 to 31).', 'invalid');
      if (!dayOk(input.dueDay)) throw new AccountError('Choose the payment due day (1 to 31).', 'invalid');
      const sourceId = input.paymentSourceAccountId ?? null;
      if (sourceId !== null) {
        const source = await new AccountRepository(tx).get(sourceId);
        if (!source?.isActive || source.kind === 'credit_card' || source.id === selfId) {
          throw new AccountError('Choose an active bank or cash account to pay from.', 'invalid');
        }
      }
    }
  }

  private async openingDraft(tx: SqlExecutor, ledgerAccountId: number, input: AccountInput) {
    const opening = await new LedgerRepository(tx).getAccountByCode(SYSTEM_ACCOUNTS.openingBalances);
    if (!opening) throw new Error('The opening balances account is missing.');
    return openingBalanceEntry({
      date: input.openingDate,
      account: ledgerAccountId,
      openingEquity: opening.id,
      amount: rawFromNatural(input.kind === 'credit_card' ? 'liability' : 'asset', input.openingBalance),
      description: `Opening balance: ${input.name.trim()}`,
    });
  }

  private cardFields(input: AccountInput) {
    const card = input.kind === 'credit_card';
    return {
      creditLimit: card ? (input.creditLimit ?? null) : null,
      statementDay: card ? (input.statementDay ?? null) : null,
      dueDay: card ? (input.dueDay ?? null) : null,
      paymentSourceAccountId: card ? (input.paymentSourceAccountId ?? null) : null,
    };
  }

  async create(input: AccountInput): Promise<number> {
    return this.db.transaction(async (tx) => {
      await this.validate(tx, input);
      const accounts = new AccountRepository(tx);
      if (await accounts.nameTaken(input.name))
        throw new AccountError('You already have an account with this name.', 'name-taken');
      const card = input.kind === 'credit_card';
      const ledgerAccountId = await this.accounting.createAccountIn(tx, {
        code: `${card ? 'liability:card' : 'asset:account'}:${globalThis.crypto.randomUUID()}`,
        name: input.name.trim(),
        type: card ? 'liability' : 'asset',
        subtype: input.kind,
      });
      const openingEntryId =
        input.openingBalance !== 0
          ? await this.accounting.postIn(tx, await this.openingDraft(tx, ledgerAccountId, input))
          : null;
      return accounts.insert({
        kind: input.kind,
        name: input.name.trim(),
        bankName: input.kind === 'cash' ? null : clean(input.bankName),
        accountType: input.accountType,
        identifier: clean(input.identifier),
        openingBalance: input.openingBalance,
        openingDate: input.openingDate,
        notes: clean(input.notes),
        ...this.cardFields(input),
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
      await this.validate(tx, full, id);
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
        bankName: current.kind === 'cash' ? null : clean(input.bankName),
        accountType: input.accountType,
        identifier: clean(input.identifier),
        openingBalance: input.openingBalance,
        openingDate: input.openingDate,
        notes: clean(input.notes),
        ...this.cardFields(full),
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
