import { writeBackup, readBackupHeader, type BackupPayload } from '@/infrastructure/backup/backup-file';
import { fromHex, utf8 } from '@/infrastructure/crypto/bytes';
import { BackupRepository } from '@/infrastructure/database/repositories/backup-repository';
import { SecurityRepository } from '@/infrastructure/database/repositories/security-repository';
import { createFinance } from '@/test-utils/finance';
import { TEST_PIN } from '@/test-utils/security';
import { BackupService } from './backup-service';
import { BudgetService } from './budget-service';
import { InvestmentService } from './investment-service';
import { LoanService } from './loan-service';
import { RecurringService } from './recurring-service';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

async function withData() {
  const f = await createFinance();
  const backups = new BackupService(f.db, f.platform.files);
  const lunch = await f.transactions.create({
    type: 'expense',
    date: '2026-12-03',
    amount: 50_000,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
    merchant: 'Example Kitchen',
  });
  const mistake = await f.transactions.create({
    type: 'expense',
    date: '2026-12-04',
    amount: 9_900,
    accountId: f.ids.cash,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.cashMethod,
  });
  await f.transactions.delete(mistake); // a reversal: posted entries that refer to each other
  await f.transactions.update(lunch, {
    type: 'expense',
    date: '2026-12-03',
    amount: 55_000,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
  });
  await f.transactions.create({
    type: 'shared_expense',
    date: '2026-12-05',
    amount: 300_000,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
    shares: [{ personName: 'Example Friend', amount: 100_000 }],
  });
  const att = await f.transactions.attach(lunch, PNG, 'image/png');
  await new InvestmentService(f.db, f.platform.files).create({
    type: 'stock',
    name: 'Example Ltd',
    openedOn: '2026-12-06',
    initial: {
      funding: 'account',
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
      date: '2026-12-06',
      amount: 1_000_000,
      unitsMilli: 10_000,
    },
  });
  await new BudgetService(f.db).saveMonth('2026-12', {
    overall: null,
    categories: [{ categoryId: f.ids.food, amount: 500_000, warningPercent: 80 }],
  });
  const recurring = new RecurringService(f.db, f.platform.files);
  await recurring.create({
    name: 'Rent',
    type: 'expense',
    amount: 1_500_000,
    accountId: f.ids.sbi,
    toAccountId: null,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.bankTransfer,
    frequency: 'monthly',
    every: 1,
    startDate: '2026-12-01',
    endDate: null,
  });
  await recurring.generate('2026-12-14');
  const sub = await f.categories.create({
    kind: 'expense',
    parentId: f.ids.food,
    name: 'Groceries',
    icon: 'shopping-cart',
    color: 'cat-2',
  });
  return { f, backups, attachmentId: att.id, sub };
}

/** Every data table, with attachment file names left out (they change on restore). */
async function snapshot(f: Awaited<ReturnType<typeof createFinance>>) {
  const tables = await new BackupRepository(f.db).dump();
  const att = tables.attachments;
  if (att) {
    const name = att.columns.indexOf('storage_name');
    tables.attachments = {
      columns: att.columns,
      rows: att.rows.map((r) => r.map((c, i) => (i === name ? null : c))),
    };
  }
  return JSON.stringify(tables);
}

describe('BackupService', () => {
  it('a backup restores exactly what it holds, attachments included, and keeps this phone’s PIN', async () => {
    const { f, backups, attachmentId } = await withData();
    const before = await snapshot(f);
    const made = await backups.create();
    expect(made.name).toMatch(/^finance-backup-\d{4}-\d{2}-\d{2}-\d{4}\.pfmbackup$/);
    expect(made.summary).toMatchObject({ transactions: 3, attachments: 1 }); // the deleted one is not counted
    // Nothing financial is readable in the file.
    const text = new TextDecoder('latin1').decode(made.data);
    expect(text).not.toContain('Example Kitchen');
    expect(text).not.toContain('Example SBI');

    // Change things after the backup, then restore it.
    await f.transactions.create({
      type: 'income',
      date: '2026-12-10',
      amount: 7_00_000,
      accountId: f.ids.icici,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
    });
    await f.accounts.create({
      kind: 'cash',
      name: 'Wallet',
      accountType: 'cash',
      openingBalance: 1_000,
      openingDate: '2026-12-10',
    });
    expect(await snapshot(f)).not.toBe(before);
    expect(await backups.inspect(made.data)).toMatchObject({ transactions: 3, accounts: 3, attachments: 1 });
    await backups.restore(made.data);

    expect(await snapshot(f)).toBe(before);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
    expect((await f.transactions.readAttachment(attachmentId)).data).toEqual(PNG);
    await f.security.lock();
    expect(await f.security.unlock(TEST_PIN)).toMatchObject({ ok: true });
  });

  it('restores loans and investments made after the backup format was designed', async () => {
    const { f, backups } = await withData();
    const loans = new LoanService(f.db);
    const loanId = await loans.create({
      lender: 'Example Lender',
      borrowedOn: '2026-12-04',
      amount: 2_00_000,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    const before = await snapshot(f);
    const made = await backups.create();

    await loans.repay(loanId, {
      date: '2026-12-09',
      principal: 50_000,
      interest: 0,
      accountId: f.ids.sbi,
      paymentMethodId: f.ids.bankTransfer,
    });
    expect(await snapshot(f)).not.toBe(before);

    await backups.restore(made.data);
    expect(await snapshot(f)).toBe(before);
    expect((await loans.get(loanId))?.loan.outstanding).toBe(2_00_000);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });

  it('keeps a safety copy, so a restore can be undone', async () => {
    const { f, backups } = await withData();
    const made = await backups.create();
    await f.transactions.create({
      type: 'income',
      date: '2026-12-10',
      amount: 123_400,
      accountId: f.ids.icici,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
      description: 'After the backup',
    });
    const latest = await snapshot(f);
    await backups.restore(made.data);
    expect(await backups.hasSafetyCopy()).toBe(true);
    await backups.undoLastRestore();
    expect(await snapshot(f)).toBe(latest);
    expect(await backups.hasSafetyCopy()).toBe(false);
    expect((await backups.historyList()).map((h) => [h.kind, h.status])).toEqual([
      ['undo_restore', 'completed'],
      ['restore', 'completed'],
      ['safety_copy', 'completed'],
    ]);
  });

  it('refuses files that are not backups, tampered or from a newer app version', async () => {
    const { backups } = await withData();
    const made = await backups.create();
    await expect(backups.inspect(utf8('hello'))).rejects.toMatchObject({ reason: 'not-a-backup' });
    const tampered = made.data.slice();
    tampered[tampered.length - 5] = (tampered[tampered.length - 5] ?? 0) ^ 0xff;
    await expect(backups.inspect(tampered)).rejects.toMatchObject({ name: 'BackupError' });
    const { header } = readBackupHeader(made.data);
    const newer = utf8(`PFM-BACKUP\n${JSON.stringify({ ...header, schemaVersion: 999 })}\n`);
    await expect(backups.inspect(new Uint8Array([...newer, 1, 2, 3]))).rejects.toMatchObject({
      reason: 'newer-version',
    });
  });

  it('a restore that fails changes nothing and leaves no files behind', async () => {
    const { f, backups } = await withData();
    const before = await snapshot(f);
    const tables = await new BackupRepository(f.db).dump();
    // Unbalance one posted entry.
    const lines = tables.journal_lines;
    const amount = lines?.columns.indexOf('amount_paise') ?? -1;
    if (!lines || amount < 0 || !lines.rows[0]) throw new Error('no lines');
    lines.rows[0][amount] = Number(lines.rows[0][amount]) + 1;
    const payload: BackupPayload = {
      tables,
      files: {},
      summary: { transactions: 0, accounts: 0, attachments: 0 },
    };
    const att = tables.attachments;
    if (att)
      payload.files = Object.fromEntries(att.rows.map((r) => [typeof r[0] === 'string' ? r[0] : '', 'AAAA']));
    const key = fromHex(await new SecurityRepository(f.db).getDatabaseKey());
    const bad = await writeBackup({
      databaseKey: key,
      escrow: null,
      createdAt: '2026-12-14T00:00:00.000Z',
      schemaVersion: 7,
      payload,
    });
    const filesBefore = (await new BackupRepository(f.db).counts()).attachments;
    await expect(backups.restore(bad)).rejects.toMatchObject({ reason: 'restore-failed' });
    expect(await snapshot(f)).toBe(before);
    expect((await new BackupRepository(f.db).counts()).attachments).toBe(filesBefore);
    expect((await backups.historyList())[0]).toMatchObject({ kind: 'restore', status: 'failed' });
  });

  it('on another phone the backup needs the recovery key it was made with', async () => {
    const { f, backups } = await withData();
    const before = await snapshot(f);
    const made = await backups.create();

    const other = await createFinance(); // a new phone: its own database key and recovery key
    const otherBackups = new BackupService(other.db, other.platform.files);
    await expect(otherBackups.inspect(made.data)).rejects.toMatchObject({ reason: 'needs-recovery-key' });
    await expect(otherBackups.inspect(made.data, other.recoveryKey)).rejects.toMatchObject({
      reason: 'wrong-recovery-key',
    });
    expect(await otherBackups.inspect(made.data, f.recoveryKey)).toMatchObject({ transactions: 3 });
    await otherBackups.restore(made.data, f.recoveryKey);
    expect(await snapshot(other)).toBe(before);
    // The new phone keeps its own PIN.
    await other.security.lock();
    expect(await other.security.unlock(TEST_PIN)).toMatchObject({ ok: true });
  });
});
