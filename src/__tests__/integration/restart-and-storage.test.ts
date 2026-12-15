import { MIGRATIONS } from '@/infrastructure/database/migrations';
import { SecurityService } from '@/services/security-service';
import { AttachmentService } from '@/services/attachment-service';
import { BackupService } from '@/services/backup-service';
import { TransactionService } from '@/services/transaction-service';
import { AccountService } from '@/services/account-service';
import { createFinance } from '@/test-utils/finance';
import { TEST_PIN } from '@/test-utils/security';

/**
 * MASTER_REQUIREMENTS §24 integration tests: application restart, and behaviour when the phone
 * cannot write files (low storage). Each restart is a new SecurityService over the same platform,
 * as when Android kills and relaunches the app.
 */
describe('application restart', () => {
  it('data, balances and the lock survive a restart; migrations are not re-applied', async () => {
    const f = await createFinance();
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 12_345,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    await f.security.lock();

    const restarted = new SecurityService(f.platform, { pinIterations: 1000 });
    expect(await restarted.status()).toMatchObject({ kind: 'locked' });
    expect(await restarted.unlock('000000')).toMatchObject({ ok: false });
    expect(await restarted.unlock(TEST_PIN)).toMatchObject({ ok: true });
    const accounts = new AccountService(restarted.database);
    expect((await accounts.get(f.ids.sbi))?.balance).toBe(5_000_000 - 12_345);
    const versions = await restarted.database.query('SELECT version FROM schema_migrations ORDER BY version');
    expect(versions.map((r) => r.version)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(await new TransactionService(restarted.database, f.platform.files).list()).toHaveLength(1);
  });

  it('failed unlock attempts still count after a restart', async () => {
    const f = await createFinance();
    await f.security.lock();
    for (let i = 0; i < 5; i += 1) await f.security.unlock('000000');
    const restarted = new SecurityService(f.platform, { pinIterations: 1000 });
    const status = await restarted.status();
    expect(status.kind).toBe('locked');
    if (status.kind === 'locked') expect(status.waitMs).toBeGreaterThan(0);
  });
});

describe('when the phone cannot write files (low storage)', () => {
  function failWrites(f: Awaited<ReturnType<typeof createFinance>>) {
    const original = f.platform.files.write.bind(f.platform.files);
    f.platform.files.write = () => Promise.reject(new Error('ENOSPC: no space left on device'));
    return () => {
      f.platform.files.write = original;
    };
  }

  it('an attachment that cannot be written leaves no record behind', async () => {
    const f = await createFinance();
    const restore = failWrites(f);
    const attachments = new AttachmentService(f.db, f.platform.files);
    await expect(attachments.store(new Uint8Array([1, 2, 3]), 'image/png')).rejects.toThrow();
    restore();
    const [row] = await f.db.query('SELECT COUNT(*) AS n FROM attachments');
    expect(row?.n).toBe(0);
  });

  it('a restore whose safety copy cannot be written changes nothing', async () => {
    const f = await createFinance();
    const backups = new BackupService(f.db, f.platform.files);
    const made = await backups.create();
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-05',
      amount: 500,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    const restore = failWrites(f);
    await expect(backups.restore(made.data)).rejects.toThrow();
    restore();
    expect(await f.transactions.list()).toHaveLength(1);
    expect(await f.balances.trialBalanceDifference()).toBe(0);
  });
});
