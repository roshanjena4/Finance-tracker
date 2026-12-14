import { methodFitsAccount, type PaymentMethodKind } from '@/domain/transactions/types';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import { AccountRepository } from '@/infrastructure/database/repositories/account-repository';
import {
  PaymentMethodRepository,
  type PaymentMethodRecord,
} from '@/infrastructure/database/repositories/payment-method-repository';

export type { PaymentMethodRecord } from '@/infrastructure/database/repositories/payment-method-repository';

export class PaymentMethodError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'name-taken' | 'invalid',
  ) {
    super(message);
    this.name = 'PaymentMethodError';
  }
}

/**
 * Payment methods (MASTER_REQUIREMENTS §6). A UPI app may name the bank account it is linked to,
 * which the transaction form uses as the default account. It never holds a balance.
 */
export class PaymentMethodService {
  constructor(
    private readonly db: SqlDriver,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  async list(): Promise<PaymentMethodRecord[]> {
    return new PaymentMethodRepository(this.db).list();
  }

  private async checkDefaultAccount(
    tx: SqlExecutor,
    kind: PaymentMethodKind,
    accountId: number | null,
  ): Promise<void> {
    if (accountId === null) return;
    const account = await new AccountRepository(tx).get(accountId);
    if (!account?.isActive) throw new PaymentMethodError('Choose an active account.', 'invalid');
    if (!methodFitsAccount(kind, account.kind))
      throw new PaymentMethodError('That account cannot be used with this method.', 'invalid');
  }

  private cleanName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40)
      throw new PaymentMethodError('Enter a name up to 40 characters.', 'invalid');
    return trimmed;
  }

  async create(input: {
    name: string;
    kind: PaymentMethodKind;
    defaultAccountId?: number | null;
  }): Promise<number> {
    const name = this.cleanName(input.name);
    return this.db.transaction(async (tx) => {
      const repo = new PaymentMethodRepository(tx);
      if (await repo.nameTaken(name))
        throw new PaymentMethodError('That name is already used.', 'name-taken');
      await this.checkDefaultAccount(tx, input.kind, input.defaultAccountId ?? null);
      return repo.insert({
        name,
        kind: input.kind,
        defaultAccountId: input.defaultAccountId ?? null,
        now: this.iso(),
      });
    });
  }

  async update(id: number, input: { name: string; defaultAccountId: number | null }): Promise<void> {
    const name = this.cleanName(input.name);
    await this.db.transaction(async (tx) => {
      const repo = new PaymentMethodRepository(tx);
      const current = await repo.get(id);
      if (!current) throw new PaymentMethodError('This payment method no longer exists.', 'not-found');
      if (await repo.nameTaken(name, id))
        throw new PaymentMethodError('That name is already used.', 'name-taken');
      await this.checkDefaultAccount(tx, current.kind, input.defaultAccountId);
      await repo.update(id, { name, defaultAccountId: input.defaultAccountId, now: this.iso() });
    });
  }

  async setEnabled(id: number, enabled: boolean): Promise<void> {
    await new PaymentMethodRepository(this.db).setEnabled(id, enabled, this.iso());
  }
}
