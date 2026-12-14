import { isLedgerDate } from '@/domain/accounting/journal';
import { naturalBalance } from '@/domain/accounting/types';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import { methodFitsAccount } from '@/domain/transactions/types';
import type { SqlDriver } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import { InvestmentRepository } from '@/infrastructure/database/repositories/investment-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import { PeopleRepository } from '@/infrastructure/database/repositories/people-repository';
import { TransactionRepository } from '@/infrastructure/database/repositories/transaction-repository';
import { AccountingService } from './accounting-service';

export class PeopleError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'invalid' | 'too-much',
  ) {
    super(message);
    this.name = 'PeopleError';
  }
}

export interface PersonOwed {
  personId: number;
  name: string;
  /** Still owed from shared expenses, less what they paid back. */
  shared: number;
  /** Still owed on loans given to them. */
  loans: number;
}

/** What people owe you (shared expenses and loans), and settling up. */
export class PeopleService {
  private readonly accounting: AccountingService;

  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.accounting = new AccountingService(db, now);
  }

  async owed(): Promise<PersonOwed[]> {
    const ledger = new LedgerRepository(this.db);
    const loans = (await new InvestmentRepository(this.db).list()).filter((i) => i.type === 'loan_given');
    const out: PersonOwed[] = [];
    for (const person of await new PeopleRepository(this.db).list()) {
      const shared = naturalBalance('asset', await ledger.rawBalance(person.receivableLedgerAccountId));
      let loanTotal = 0;
      for (const loan of loans.filter((l) => l.personId === person.id)) {
        loanTotal += naturalBalance('asset', await ledger.rawBalance(loan.ledgerAccountId));
      }
      out.push({ personId: person.id, name: person.name, shared, loans: loanTotal });
    }
    return out;
  }

  /** The person paid back part or all of what they owe from shared expenses. */
  async settle(input: {
    personId: number;
    date: string;
    amount: number;
    accountId: number;
    paymentMethodId: number;
    notes?: string;
  }): Promise<number> {
    if (!isLedgerDate(input.date)) throw new PeopleError('Choose a valid date.', 'invalid');
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_ABS_PAISE) {
      throw new PeopleError('Enter the amount received.', 'invalid');
    }
    return this.db.transaction(async (tx) => {
      const person = (await new PeopleRepository(tx).list()).find((p) => p.id === input.personId);
      if (!person) throw new PeopleError('This person no longer exists.', 'not-found');
      const owed = naturalBalance(
        'asset',
        await new LedgerRepository(tx).rawBalance(person.receivableLedgerAccountId),
      );
      if (input.amount > owed)
        throw new PeopleError('That is more than they owe from shared expenses.', 'too-much');
      const account = await new AccountRepository(tx).get(input.accountId);
      if (!account?.isActive || account.kind === 'credit_card')
        throw new PeopleError('Choose an active bank or cash account.', 'invalid');
      const method = await new PaymentMethodRepository(tx).get(input.paymentMethodId);
      if (!method?.isEnabled || !methodFitsAccount(method.kind, account.kind)) {
        throw new PeopleError('That payment method cannot be used with this account.', 'invalid');
      }
      const entryId = await this.accounting.postIn(tx, {
        kind: 'loan_repayment_received',
        date: input.date,
        description: `Received from ${person.name}`,
        lines: [
          { accountId: account.ledgerAccountId, amount: input.amount },
          { accountId: person.receivableLedgerAccountId, amount: -input.amount },
        ],
      });
      return new TransactionRepository(tx).insertSpecial({
        type: 'settlement',
        journalEntryId: entryId,
        date: input.date,
        amount: input.amount,
        accountId: account.id,
        paymentMethodId: method.id,
        categoryId: null,
        investmentId: null,
        investmentAction: null,
        unitsMilli: null,
        realizedGain: null,
        personId: person.id,
        description: `Received from ${person.name}`,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        now: new Date(this.now()).toISOString(),
      });
    });
  }

  async deleteSettlement(transactionId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new TransactionRepository(tx);
      const record = await repo.get(transactionId);
      if (record?.type !== 'settlement')
        throw new PeopleError('This settlement no longer exists.', 'not-found');
      if (record.status === 'deleted') return;
      await this.accounting.reverseIn(tx, record.journalEntryId, 'Settlement deleted');
      await repo.markDeleted(transactionId, new Date(this.now()).toISOString());
    });
  }
}
