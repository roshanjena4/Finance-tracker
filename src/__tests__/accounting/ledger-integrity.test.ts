/**
 * Corrections, atomicity and the database's own guards. These go around the services with raw
 * SQL on purpose: the ledger must stay correct even if application code has a bug.
 */
import { expenseEntry, incomeEntry, openingBalanceEntry } from '@/domain/accounting/posting-rules';
import { JournalError } from '@/domain/accounting/journal';
import { AccountingError } from '@/services/accounting-service';
import { createLedger, rupees } from './ledger-fixture';

const MARCH = '2026-03-10';

describe('corrections', () => {
  it('deleting reverses on the original date, so that month reads as if it never happened', async () => {
    const { accounting, balances, accounts } = await createLedger();
    await accounting.post(
      openingBalanceEntry({
        date: '2026-01-01',
        account: accounts.sbi,
        openingEquity: accounts.opening,
        amount: rupees(1_000),
      }),
    );
    const mistake = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    const reversal = await accounting.reverse(mistake);

    const entry = await accounting.getEntry(reversal);
    expect(entry).toMatchObject({ kind: 'reversal', date: MARCH, reversesEntryId: mistake });
    expect(await balances.periodTotals('2026-03-01', '2026-03-31')).toMatchObject({ income: 0, expenses: 0 });
    expect(await balances.balance(accounts.sbi)).toBe(rupees(1_000));
    // The original is still there, unchanged, for the audit trail.
    expect((await accounting.getEntry(mistake))?.status).toBe('posted');
  });

  it('cannot reverse twice, or reverse a reversal', async () => {
    const { accounting, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    const id = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    const reversal = await accounting.reverse(id);
    await expect(accounting.reverse(id)).rejects.toMatchObject({ reason: 'already-reversed' });
    await expect(accounting.reverse(reversal)).rejects.toMatchObject({ reason: 'is-reversal' });
  });

  it('editing reverses the original and posts a linked correction', async () => {
    const { accounting, balances, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    const id = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    const corrected = await accounting.replace(
      id,
      expenseEntry({ date: MARCH, amount: rupees(450), from: accounts.sbi, expense: accounts.expense }),
    );
    expect(await balances.balance(accounts.expense)).toBe(rupees(450));
    expect((await accounting.getEntry(corrected))?.replacesEntryId).toBe(id);
    expect(await balances.trialBalanceDifference()).toBe(0);
  });

  it('a failed edit changes nothing at all', async () => {
    const { accounting, balances, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    const id = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    const missingAccount = 99_999;
    await expect(
      accounting.replace(
        id,
        expenseEntry({ date: MARCH, amount: rupees(450), from: missingAccount, expense: accounts.expense }),
      ),
    ).rejects.toBeInstanceOf(AccountingError);
    expect(await balances.balance(accounts.expense)).toBe(rupees(500));
    await expect(accounting.reverse(id)).resolves.toBeGreaterThan(0); // it was never reversed
  });

  it('audits postings, reversals and edits without amounts', async () => {
    const { db, accounting, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    const id = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    await accounting.replace(
      id,
      expenseEntry({ date: MARCH, amount: rupees(450), from: accounts.sbi, expense: accounts.expense }),
    );
    const events = (
      await db.query(
        "SELECT event_type, details FROM audit_logs WHERE event_type LIKE 'ledger.entry%' ORDER BY id",
      )
    ).map((r) => r.event_type);
    expect(events).toEqual([
      'ledger.entry_posted', // the opening balance
      'ledger.entry_posted',
      'ledger.entry_reversed',
      'ledger.entry_posted',
      'ledger.entry_replaced',
    ]);
    const details = JSON.stringify(await db.query('SELECT details FROM audit_logs'));
    expect(details).not.toContain('50000');
    expect(details).not.toContain('45000');
  });
});

describe('validation before posting', () => {
  it('rejects unbalanced, single-line, zero and fractional entries', async () => {
    const { accounting, accounts } = await createLedger();
    const base = { date: MARCH, kind: 'adjustment' as const };
    await expect(
      accounting.post({
        ...base,
        lines: [
          { accountId: accounts.sbi, amount: 100 },
          { accountId: accounts.cash, amount: -99 },
        ],
      }),
    ).rejects.toMatchObject({ problem: 'unbalanced' });
    await expect(
      accounting.post({
        ...base,
        lines: [
          { accountId: accounts.sbi, amount: 0 },
          { accountId: accounts.cash, amount: 0 },
        ],
      }),
    ).rejects.toMatchObject({ problem: 'zero-amount' });
    await expect(
      accounting.post({ ...base, lines: [{ accountId: accounts.sbi, amount: 100 }] }),
    ).rejects.toMatchObject({ problem: 'too-few-lines' });
    await expect(
      accounting.post({
        ...base,
        lines: [
          { accountId: accounts.sbi, amount: 0.5 },
          { accountId: accounts.cash, amount: -0.5 },
        ],
      }),
    ).rejects.toBeInstanceOf(JournalError);
    await expect(
      accounting.post({
        ...base,
        date: '2026-02-30',
        lines: [
          { accountId: accounts.sbi, amount: 1 },
          { accountId: accounts.cash, amount: -1 },
        ],
      }),
    ).rejects.toMatchObject({ problem: 'invalid-date' });
  });

  it('refuses inactive accounts for new entries', async () => {
    const { db, accounting, accounts } = await createLedger();
    await db.run('UPDATE ledger_accounts SET is_active = 0 WHERE id = ?', [accounts.icici]);
    await expect(
      accounting.post(
        incomeEntry({ date: MARCH, amount: 100, into: accounts.icici, income: accounts.income }),
      ),
    ).rejects.toMatchObject({
      reason: 'inactive-account',
    });
  });
});

describe('database guards (bypassing the services)', () => {
  async function draftWithLines(
    db: Awaited<ReturnType<typeof createLedger>>['db'],
    lines: [number, number][],
  ) {
    const { lastInsertId } = await db.run(
      "INSERT INTO journal_entries (entry_date, kind, status, created_at) VALUES ('2026-03-10', 'adjustment', 'draft', 'now')",
    );
    if (lastInsertId === null) throw new Error('no id');
    let n = 0;
    for (const [account, amount] of lines) {
      n += 1;
      await db.run(
        'INSERT INTO journal_lines (entry_id, line_no, ledger_account_id, amount_paise) VALUES (?, ?, ?, ?)',
        [lastInsertId, n, account, amount],
      );
    }
    return lastInsertId;
  }
  const post = (db: Awaited<ReturnType<typeof createLedger>>['db'], id: number) =>
    db.run("UPDATE journal_entries SET status = 'posted', posted_at = 'now' WHERE id = ?", [id]);

  it('will not post an unbalanced or one-line entry', async () => {
    const { db, accounts } = await createLedger();
    await expect(
      post(
        db,
        await draftWithLines(db, [
          [accounts.sbi, 100],
          [accounts.cash, -50],
        ]),
      ),
    ).rejects.toThrow();
    await expect(post(db, await draftWithLines(db, [[accounts.sbi, 100]]))).rejects.toThrow();
  });

  it('will not insert an entry directly as posted', async () => {
    const { db } = await createLedger();
    await expect(
      db.run(
        "INSERT INTO journal_entries (entry_date, kind, status, created_at, posted_at) VALUES ('2026-03-10', 'adjustment', 'posted', 'now', 'now')",
      ),
    ).rejects.toThrow();
  });

  it('will not change or delete posted entries or their lines', async () => {
    const { db, accounting, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    const id = await accounting.post(
      expenseEntry({ date: MARCH, amount: rupees(500), from: accounts.sbi, expense: accounts.expense }),
    );
    await expect(
      db.run('UPDATE journal_lines SET amount_paise = 1 WHERE entry_id = ?', [id]),
    ).rejects.toThrow();
    await expect(db.run('DELETE FROM journal_lines WHERE entry_id = ?', [id])).rejects.toThrow();
    await expect(
      db.run("UPDATE journal_entries SET entry_date = '2026-04-01' WHERE id = ?", [id]),
    ).rejects.toThrow();
    await expect(db.run('DELETE FROM journal_entries WHERE id = ?', [id])).rejects.toThrow();
    await expect(
      db.run(
        'INSERT INTO journal_lines (entry_id, line_no, ledger_account_id, amount_paise) VALUES (?, 9, ?, 5)',
        [id, accounts.cash],
      ),
    ).rejects.toThrow();
  });

  it('will not store fractional or zero amounts, or reverse a draft', async () => {
    const { db, accounts } = await createLedger();
    await expect(draftWithLines(db, [[accounts.sbi, 0]])).rejects.toThrow();
    await expect(draftWithLines(db, [[accounts.sbi, 1.5]])).rejects.toThrow();
    const draft = await draftWithLines(db, [
      [accounts.sbi, 100],
      [accounts.cash, -100],
    ]);
    await expect(
      db.run(
        "INSERT INTO journal_entries (entry_date, kind, status, reverses_entry_id, created_at) VALUES ('2026-03-10', 'reversal', 'draft', ?, 'now')",
        [draft],
      ),
    ).rejects.toThrow();
  });

  it('will not change the type of an account that has entries', async () => {
    const { db, accounting, accounts } = await createLedger({ sbiOpening: rupees(10_000) });
    await accounting.post(
      expenseEntry({ date: MARCH, amount: 100, from: accounts.sbi, expense: accounts.expense }),
    );
    await expect(
      db.run("UPDATE ledger_accounts SET type = 'liability', subtype = 'payable' WHERE id = ?", [
        accounts.sbi,
      ]),
    ).rejects.toThrow();
  });

  it('drafts never affect balances', async () => {
    const { db, balances, accounts } = await createLedger();
    await draftWithLines(db, [
      [accounts.sbi, 100_000],
      [accounts.income, -100_000],
    ]);
    expect(await balances.balance(accounts.sbi)).toBe(0);
    expect(await balances.netWorth()).toEqual({ assets: 0, liabilities: 0, netWorth: 0 });
  });
});
