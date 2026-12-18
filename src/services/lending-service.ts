import { isLedgerDate } from '@/domain/accounting/journal';
import { naturalBalance } from '@/domain/accounting/types';
import {
  INTEREST_METHODS,
  loanPosition,
  type InterestMethod,
  type LoanMovement,
  type LoanPosition,
  type LoanTerms,
  type RatePeriod,
} from '@/domain/lending/interest';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { Bytes } from '@/infrastructure/crypto/bytes';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import {
  AttachmentRepository,
  type AttachmentRecord,
} from '@/infrastructure/database/repositories/attachment-repository';
import {
  InvestmentRepository,
  type InvestmentRecord,
} from '@/infrastructure/database/repositories/investment-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import {
  DOCUMENT_LABELS,
  LendingRepository,
  type BorrowerDetails,
  type BorrowerRecord,
  type DocumentLabel,
  type WitnessFields,
  type WitnessRecord,
} from '@/infrastructure/database/repositories/lending-repository';
import { PeopleRepository } from '@/infrastructure/database/repositories/people-repository';
import type { TransactionRecord } from '@/infrastructure/database/repositories/transaction-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { todayLocal } from '@/utils/dates';
import { AccountingService } from './accounting-service';
import { AttachmentService } from './attachment-service';
import { InvestmentError, InvestmentService } from './investment-service';

export type {
  AttachmentRecord,
  BorrowerDetails,
  BorrowerRecord,
  DocumentLabel,
  WitnessFields,
  WitnessRecord,
};
export { DOCUMENT_LABELS };

export class LendingError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'invalid' | 'too-much' | 'duplicate',
  ) {
    super(message);
    this.name = 'LendingError';
  }
}

export interface LoanSummary {
  investment: InvestmentRecord;
  terms: LoanTerms;
  position: LoanPosition;
  /** The due date has passed and something is still to come back. */
  overdue: boolean;
}

export interface BorrowerSummary {
  personId: number;
  name: string;
  relationship: string | null;
  phone: string | null;
  loans: LoanSummary[];
  activeLoans: number;
  lent: number;
  outstanding: number;
  interestDue: number;
  interestReceived: number;
  /** Outstanding principal plus estimated interest due. */
  receivable: number;
  /** Still owed from shared expenses. */
  shared: number;
  overdue: boolean;
}

export interface LendingOverview {
  borrowers: BorrowerSummary[];
  lent: number;
  outstanding: number;
  interestReceived: number;
  interestDue: number;
  receivable: number;
  shared: number;
}

export interface DocumentItem {
  attachment: AttachmentRecord;
  label: DocumentLabel;
  note: string | null;
}

export interface WitnessItem extends WitnessRecord {
  documents: AttachmentRecord[];
}

export interface LoanDetail extends LoanSummary {
  borrower: BorrowerRecord;
  witnesses: WitnessItem[];
  documents: DocumentItem[];
  events: TransactionRecord[];
}

export interface BorrowerDetail {
  borrower: BorrowerRecord;
  documents: { attachment: AttachmentRecord; note: string | null }[];
  summary: BorrowerSummary;
}

export interface TermsInput {
  method: InterestMethod;
  /** Rate per period in basis points (ignored for none and fixed). */
  rateBps?: number | null;
  period?: RatePeriod;
  /** For fixed: the total to be paid back, in paise. */
  agreedAmount?: number | null;
}

export type LendFunding =
  | { funding: 'account'; accountId: number; paymentMethodId: number }
  /** Lent before you started using the app: no account moves now. */
  | { funding: 'existing' };

export interface LendInput {
  personId: number;
  /** Optional label for the loan; defaults to "Loan to <name>". */
  name?: string;
  date: string;
  amount: number;
  funding: LendFunding;
  terms: TermsInput;
  dueDate?: string | null;
  notes?: string;
  witnesses?: WitnessFields[];
}

export interface RepayInput {
  date: string;
  /** Paise towards the principal (0 for interest only). */
  principal: number;
  /** Paise of interest received (0 for none). */
  interest: number;
  accountId: number;
  paymentMethodId: number;
  /** The income category for the interest; required when interest > 0. */
  categoryId?: number | null;
  notes?: string;
}

const text = (v: string | null | undefined, max: number, label: string): string | null => {
  const t = v?.trim();
  if (!t) return null;
  if (t.length > max) throw new LendingError(`Keep ${label} under ${String(max + 1)} characters.`, 'invalid');
  return t;
};

function cleanDetails(d: Partial<BorrowerDetails>): BorrowerDetails {
  return {
    phone: text(d.phone, 30, 'the phone number'),
    address: text(d.address, 300, 'the address'),
    relationship: text(d.relationship, 60, 'the relationship'),
    description: text(d.description, 300, 'the description'),
    notes: text(d.notes, 2000, 'the notes'),
  };
}

function cleanWitness(w: WitnessFields): WitnessFields {
  const name = w.name.trim();
  if (name.length < 1 || name.length > 60)
    throw new LendingError('Enter the witness’s name, up to 60 characters.', 'invalid');
  return {
    name,
    phone: text(w.phone, 30, 'the phone number'),
    address: text(w.address, 300, 'the address'),
  };
}

function cleanTerms(t: TermsInput): {
  method: InterestMethod;
  rateBps: number;
  period: RatePeriod;
  agreed: number | null;
} {
  if (!INTEREST_METHODS.includes(t.method)) throw new LendingError('Choose how interest works.', 'invalid');
  const period: RatePeriod = t.period === 'month' ? 'month' : 'year';
  if (t.method === 'simple' || t.method === 'compound') {
    const rate = t.rateBps ?? 0;
    if (!Number.isSafeInteger(rate) || rate <= 0 || rate > 10_000)
      throw new LendingError('Enter an interest rate between 0.01% and 100%.', 'invalid');
    return { method: t.method, rateBps: rate, period, agreed: null };
  }
  if (t.method === 'fixed') {
    const agreed = t.agreedAmount ?? 0;
    if (!Number.isSafeInteger(agreed) || agreed <= 0 || agreed > MAX_ABS_PAISE)
      throw new LendingError('Enter the total amount to be paid back.', 'invalid');
    return { method: 'fixed', rateBps: 0, period, agreed };
  }
  return { method: 'none', rateBps: 0, period, agreed: null };
}

function withoutEvents(s: LoanSummary & { events: TransactionRecord[] }): LoanSummary {
  return { investment: s.investment, terms: s.terms, position: s.position, overdue: s.overdue };
}

function validAmount(amount: number, message: string): void {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_ABS_PAISE)
    throw new LendingError(message, 'invalid');
}

/** Investment errors carry messages written for people; pass them on as lending errors. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof InvestmentError) {
      const reason =
        error.reason === 'too-much' ? 'too-much' : error.reason === 'not-found' ? 'not-found' : 'invalid';
      throw new LendingError(error.message, reason);
    }
    throw error;
  }
}

/**
 * Money you lent to people (owner's decision, December 2026): borrowers with their details and ID
 * proofs, loans with interest terms (none, a fixed amount, simple or compound), witnesses and
 * labelled documents, and repayments split into principal and interest.
 *
 * Each loan is an investment of type loan_given with its own receivable ledger account; lending is
 * a `buy`, principal coming back a `withdraw`, interest an `interest_paid` (income when received).
 * Interest that the terms give but that has not been received is an estimate for display only and
 * is never posted (docs/ACCOUNTING_CONVENTIONS.md §4g).
 */
export class LendingService {
  private readonly investments: InvestmentService;
  private readonly accounting: AccountingService;

  constructor(
    private readonly db: SqlDriver,
    private readonly files: FileStore,
    private readonly now: () => number = () => Date.now(),
    private readonly today: () => string = todayLocal,
  ) {
    this.investments = new InvestmentService(db, files, now);
    this.accounting = new AccountingService(db, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private attachmentsService(): AttachmentService {
    return new AttachmentService(this.db, this.files, this.now);
  }

  private async loanRecord(db: SqlExecutor, id: number): Promise<InvestmentRecord> {
    const inv = await new InvestmentRepository(db).get(id);
    if (inv?.type !== 'loan_given') throw new LendingError('This loan no longer exists.', 'not-found');
    return inv;
  }

  private async borrowerRecord(db: SqlExecutor, personId: number): Promise<BorrowerRecord> {
    const b = await new LendingRepository(db).borrower(personId);
    if (!b) throw new LendingError('This person no longer exists.', 'not-found');
    return b;
  }

  // Reading

  private async termsOf(db: SqlExecutor, inv: InvestmentRecord): Promise<LoanTerms> {
    const stored = await new LendingRepository(db).terms(inv.id);
    const rate = inv.interestRateBps ?? 0;
    // A backup from before migration 9 restores with no method: a rate means simple interest.
    const method = stored?.method ?? (rate > 0 ? 'simple' : 'none');
    return {
      method,
      rateBps: rate,
      period: stored?.period ?? 'year',
      agreedAmount: stored?.agreedAmount ?? null,
    };
  }

  private movements(events: TransactionRecord[]): LoanMovement[] {
    const out: LoanMovement[] = [];
    for (const e of events) {
      const kind =
        e.investmentAction === 'buy' || e.investmentAction === 'opening'
          ? 'lend'
          : e.investmentAction === 'withdraw'
            ? 'principal'
            : e.investmentAction === 'interest_paid'
              ? 'interest'
              : null;
      if (kind) out.push({ date: e.date, kind, amount: e.amount });
    }
    return out;
  }

  private async summarise(
    db: SqlExecutor,
    inv: InvestmentRecord,
  ): Promise<LoanSummary & { events: TransactionRecord[] }> {
    const terms = await this.termsOf(db, inv);
    const events = await this.investments.events(inv.id);
    const today = this.today();
    const position = loanPosition(terms, this.movements(events), today);
    const overdue =
      inv.expectedRepaymentDate !== null && inv.expectedRepaymentDate < today && position.receivable > 0;
    return { investment: inv, terms, position, overdue, events };
  }

  private borrowerSummary(
    person: { id: number; name: string; relationship: string | null; phone: string | null },
    loans: LoanSummary[],
    shared: number,
  ): BorrowerSummary {
    const sum = (f: (l: LoanSummary) => number) => loans.reduce((s, l) => s + f(l), 0);
    return {
      personId: person.id,
      name: person.name,
      relationship: person.relationship,
      phone: person.phone,
      loans,
      activeLoans: loans.filter((l) => l.investment.status === 'active').length,
      lent: sum((l) => l.position.lent),
      outstanding: sum((l) => l.position.outstanding),
      interestDue: sum((l) => l.position.interestDue),
      interestReceived: sum((l) => l.position.interestReceived),
      receivable: sum((l) => l.position.receivable),
      shared,
      overdue: loans.some((l) => l.overdue),
    };
  }

  /** Everyone you lent to or who owes you from shared expenses, with totals. */
  async overview(): Promise<LendingOverview> {
    const loans = (await new InvestmentRepository(this.db).list()).filter((i) => i.type === 'loan_given');
    const summaries: LoanSummary[] = [];
    for (const inv of loans) {
      summaries.push(withoutEvents(await this.summarise(this.db, inv)));
    }
    const ledger = new LedgerRepository(this.db);
    const lending = new LendingRepository(this.db);
    const borrowers: BorrowerSummary[] = [];
    for (const person of await new PeopleRepository(this.db).list()) {
      const mine = summaries.filter((l) => l.investment.personId === person.id);
      const shared = naturalBalance('asset', await ledger.rawBalance(person.receivableLedgerAccountId));
      if (mine.length === 0 && shared <= 0) continue;
      const details = await lending.borrower(person.id);
      borrowers.push(
        this.borrowerSummary(
          {
            id: person.id,
            name: person.name,
            relationship: details?.relationship ?? null,
            phone: details?.phone ?? null,
          },
          mine,
          Math.max(0, shared),
        ),
      );
    }
    // Most still to come back first; settled people last.
    borrowers.sort(
      (a, b) => b.receivable + b.shared - (a.receivable + a.shared) || a.name.localeCompare(b.name),
    );
    const total = (f: (b: BorrowerSummary) => number) => borrowers.reduce((s, b) => s + f(b), 0);
    return {
      borrowers,
      lent: total((b) => b.lent),
      outstanding: total((b) => b.outstanding),
      interestReceived: total((b) => b.interestReceived),
      interestDue: total((b) => b.interestDue),
      receivable: total((b) => b.receivable),
      shared: total((b) => b.shared),
    };
  }

  /** Everyone already known (for choosing a borrower). */
  async people(): Promise<{ id: number; name: string }[]> {
    return (await new PeopleRepository(this.db).list()).map((p) => ({ id: p.id, name: p.name }));
  }

  async borrower(personId: number): Promise<BorrowerDetail> {
    const borrower = await this.borrowerRecord(this.db, personId);
    const lending = new LendingRepository(this.db);
    const attachments = new AttachmentRepository(this.db);
    const documents: BorrowerDetail['documents'] = [];
    for (const link of await lending.personAttachments(personId)) {
      const attachment = await attachments.get(link.attachmentId);
      if (attachment) documents.push({ attachment, note: link.note });
    }
    const loans: LoanSummary[] = [];
    for (const inv of (await new InvestmentRepository(this.db).list()).filter(
      (i) => i.type === 'loan_given' && i.personId === personId,
    )) {
      loans.push(withoutEvents(await this.summarise(this.db, inv)));
    }
    const person = (await new PeopleRepository(this.db).list()).find((p) => p.id === personId);
    const shared = person
      ? Math.max(
          0,
          naturalBalance(
            'asset',
            await new LedgerRepository(this.db).rawBalance(person.receivableLedgerAccountId),
          ),
        )
      : 0;
    return { borrower, documents, summary: this.borrowerSummary(borrower, loans, shared) };
  }

  async loan(id: number): Promise<LoanDetail> {
    const inv = await this.loanRecord(this.db, id);
    const summary = await this.summarise(this.db, inv);
    if (inv.personId === null) throw new LendingError('This loan has no borrower.', 'not-found');
    const borrower = await this.borrowerRecord(this.db, inv.personId);
    const lending = new LendingRepository(this.db);
    const attachments = new AttachmentRepository(this.db);
    const witnesses: WitnessItem[] = [];
    for (const w of await lending.witnesses(id)) {
      const documents: AttachmentRecord[] = [];
      for (const attId of await lending.witnessAttachmentIds(w.id)) {
        const a = await attachments.get(attId);
        if (a) documents.push(a);
      }
      witnesses.push({ ...w, documents });
    }
    const documents: DocumentItem[] = [];
    for (const link of await lending.loanAttachmentLabels(id)) {
      const attachment = await attachments.get(link.attachmentId);
      if (attachment) documents.push({ attachment, label: link.label, note: link.note });
    }
    return { ...summary, borrower, witnesses, documents };
  }

  /** What the loan would stand at on another date (for "estimate at the due date"). */
  async estimate(id: number, asOf: string): Promise<LoanPosition> {
    if (!isLedgerDate(asOf)) throw new LendingError('Choose a valid date.', 'invalid');
    const inv = await this.loanRecord(this.db, id);
    const terms = await this.termsOf(this.db, inv);
    return loanPosition(terms, this.movements(await this.investments.events(id)), asOf);
  }

  // Borrowers

  async createBorrower(name: string, details: Partial<BorrowerDetails> = {}): Promise<number> {
    const clean = name.trim();
    if (clean.length < 1 || clean.length > 60)
      throw new LendingError('Enter a name up to 60 characters.', 'invalid');
    const d = cleanDetails(details);
    return this.db.transaction(async (tx) => {
      const people = new PeopleRepository(tx);
      if (await people.findByName(clean))
        throw new LendingError('Someone with this name is already saved.', 'duplicate');
      const receivable = await this.accounting.createAccountIn(tx, {
        code: `asset:receivable:person:${globalThis.crypto.randomUUID()}`,
        name: `Owed by ${clean}`,
        type: 'asset',
        subtype: 'receivable',
      });
      const id = await people.insert(clean, receivable, this.iso());
      await new LendingRepository(tx).updateBorrower(id, clean, d, this.iso());
      return id;
    });
  }

  async updateBorrower(personId: number, name: string, details: Partial<BorrowerDetails>): Promise<void> {
    const clean = name.trim();
    if (clean.length < 1 || clean.length > 60)
      throw new LendingError('Enter a name up to 60 characters.', 'invalid');
    const d = cleanDetails(details);
    await this.db.transaction(async (tx) => {
      await this.borrowerRecord(tx, personId);
      const same = await new PeopleRepository(tx).findByName(clean);
      if (same && same.id !== personId)
        throw new LendingError('Someone with this name is already saved.', 'duplicate');
      await new LendingRepository(tx).updateBorrower(personId, clean, d, this.iso());
    });
  }

  async attachBorrowerDocument(
    personId: number,
    data: Bytes,
    mimeType: string,
    note?: string,
  ): Promise<AttachmentRecord> {
    await this.borrowerRecord(this.db, personId);
    const n = text(note, 200, 'the note');
    const service = this.attachmentsService();
    const record = await service.store(data, mimeType);
    try {
      await this.db.transaction((tx) =>
        new LendingRepository(tx).linkPersonAttachment(personId, record.id, n, this.iso()),
      );
    } catch (error) {
      await service.delete(record.id);
      throw error;
    }
    return record;
  }

  async removeBorrowerDocument(personId: number, attachmentId: string): Promise<void> {
    await this.db.transaction((tx) =>
      new LendingRepository(tx).unlinkPersonAttachment(personId, attachmentId),
    );
    await this.attachmentsService().delete(attachmentId);
  }

  // Loans

  /** Lends money to someone: the loan, its terms, due date and witnesses, saved together. */
  async lend(input: LendInput): Promise<number> {
    if (!isLedgerDate(input.date)) throw new LendingError('Choose a valid date.', 'invalid');
    validAmount(input.amount, 'Enter the amount you lent.');
    const terms = cleanTerms(input.terms);
    if (terms.method === 'fixed' && (terms.agreed ?? 0) < input.amount)
      throw new LendingError('The amount to be paid back cannot be less than the amount lent.', 'invalid');
    const due = input.dueDate ?? null;
    if (due !== null && (!isLedgerDate(due) || due < input.date))
      throw new LendingError('Choose a due date on or after the date you lent.', 'invalid');
    const witnesses = (input.witnesses ?? []).filter((w) => w.name.trim() !== '').map(cleanWitness);
    const notes = text(input.notes, 2000, 'the notes');
    return translate(() =>
      this.db.transaction(async (tx) => {
        const person = await this.borrowerRecord(tx, input.personId);
        const name = text(input.name, 100, 'the name') ?? `Loan to ${person.name}`.slice(0, 100);
        const id = await this.investments.createIn(tx, {
          type: 'loan_given',
          name,
          personName: person.name,
          openedOn: input.date,
          ...(terms.rateBps > 0 ? { interestRateBps: terms.rateBps } : {}),
          ...(due !== null ? { expectedRepaymentDate: due } : {}),
          ...(notes !== null ? { notes } : {}),
          initial:
            input.funding.funding === 'account'
              ? {
                  funding: 'account',
                  date: input.date,
                  amount: input.amount,
                  accountId: input.funding.accountId,
                  paymentMethodId: input.funding.paymentMethodId,
                }
              : { funding: 'existing', date: input.date, amount: input.amount },
        });
        const now = this.iso();
        const lending = new LendingRepository(tx);
        await lending.setTerms(
          id,
          { method: terms.method, period: terms.period, agreedAmount: terms.agreed },
          now,
        );
        for (const w of witnesses) await lending.insertWitness(id, w, now);
        return id;
      }),
    );
  }

  /** Lends more on the same loan (reopens it if it was fully repaid). */
  async lendMore(
    id: number,
    input: { date: string; amount: number; accountId: number; paymentMethodId: number; notes?: string },
  ): Promise<number> {
    validAmount(input.amount, 'Enter the amount you lent.');
    return translate(() =>
      this.db.transaction(async (tx) => {
        const inv = await this.loanRecord(tx, id);
        if (inv.status === 'closed')
          await new InvestmentRepository(tx).setStatus(id, 'active', null, this.iso());
        return this.investments.recordWithin(tx, id, {
          action: 'buy',
          date: input.date,
          amount: input.amount,
          accountId: input.accountId,
          paymentMethodId: input.paymentMethodId,
          ...(input.notes ? { notes: input.notes } : {}),
        });
      }),
    );
  }

  /**
   * Money received back: interest and principal in one go (either may be zero, not both). The
   * principal cannot be more than is outstanding; the loan closes when the principal is all back.
   */
  async repay(id: number, input: RepayInput): Promise<void> {
    if (!isLedgerDate(input.date)) throw new LendingError('Choose a valid date.', 'invalid');
    const principal = input.principal;
    const interest = input.interest;
    if (!Number.isSafeInteger(principal) || !Number.isSafeInteger(interest) || principal < 0 || interest < 0)
      throw new LendingError('Enter the amounts received.', 'invalid');
    if (principal + interest <= 0) throw new LendingError('Enter the amount received.', 'invalid');
    if (principal + interest > MAX_ABS_PAISE) throw new LendingError('That amount is too large.', 'invalid');
    await translate(() =>
      this.db.transaction(async (tx) => {
        const inv = await this.loanRecord(tx, id);
        if (inv.status === 'closed') throw new LendingError('This loan is already repaid.', 'invalid');
        const outstanding = naturalBalance(
          'asset',
          await new LedgerRepository(tx).rawBalance(inv.ledgerAccountId),
        );
        if (principal > outstanding)
          throw new LendingError('That is more than the principal still owed.', 'too-much');
        const common = {
          date: input.date,
          accountId: input.accountId,
          paymentMethodId: input.paymentMethodId,
          ...(input.notes?.trim() ? { notes: input.notes } : {}),
        };
        // Interest first: repaying all the principal closes the loan.
        if (interest > 0)
          await this.investments.recordWithin(tx, id, {
            ...common,
            action: 'interest_paid',
            amount: interest,
            categoryId: input.categoryId ?? null,
          });
        if (principal > 0)
          await this.investments.recordWithin(tx, id, { ...common, action: 'withdraw', amount: principal });
      }),
    );
  }

  async deleteEvent(transactionId: number): Promise<void> {
    await translate(() => this.investments.deleteEvent(transactionId));
  }

  /** Changes the terms, due date, name and notes. Past repayments stay as recorded. */
  async updateLoan(
    id: number,
    input: { name: string; terms: TermsInput; dueDate: string | null; notes?: string },
  ): Promise<void> {
    const terms = cleanTerms(input.terms);
    if (input.dueDate !== null && !isLedgerDate(input.dueDate))
      throw new LendingError('Choose a valid due date.', 'invalid');
    await translate(async () => {
      const inv = await this.loanRecord(this.db, id);
      await this.investments.updateDetails(id, {
        name: input.name,
        ...(inv.institution ? { institution: inv.institution } : {}),
        ...(input.notes?.trim() ? { notes: input.notes } : {}),
        ...(terms.rateBps > 0 ? { interestRateBps: terms.rateBps } : {}),
        ...(input.dueDate ? { expectedRepaymentDate: input.dueDate } : {}),
      });
      await this.db.transaction((tx) =>
        new LendingRepository(tx).setTerms(
          id,
          { method: terms.method, period: terms.period, agreedAmount: terms.agreed },
          this.iso(),
        ),
      );
    });
  }

  // Witnesses

  async addWitness(id: number, w: WitnessFields): Promise<number> {
    const clean = cleanWitness(w);
    return this.db.transaction(async (tx) => {
      await this.loanRecord(tx, id);
      return new LendingRepository(tx).insertWitness(id, clean, this.iso());
    });
  }

  async updateWitness(witnessId: number, w: WitnessFields): Promise<void> {
    const clean = cleanWitness(w);
    await this.db.transaction(async (tx) => {
      const repo = new LendingRepository(tx);
      if (!(await repo.witness(witnessId)))
        throw new LendingError('This witness no longer exists.', 'not-found');
      await repo.updateWitness(witnessId, clean, this.iso());
    });
  }

  async removeWitness(witnessId: number): Promise<void> {
    const ids = await new LendingRepository(this.db).witnessAttachmentIds(witnessId);
    await this.db.transaction((tx) => new LendingRepository(tx).deleteWitness(witnessId));
    const service = this.attachmentsService();
    for (const attId of ids) await service.delete(attId);
  }

  async attachWitnessDocument(witnessId: number, data: Bytes, mimeType: string): Promise<AttachmentRecord> {
    if (!(await new LendingRepository(this.db).witness(witnessId)))
      throw new LendingError('This witness no longer exists.', 'not-found');
    const service = this.attachmentsService();
    const record = await service.store(data, mimeType);
    try {
      await this.db.transaction((tx) =>
        new LendingRepository(tx).linkWitnessAttachment(witnessId, record.id, this.iso()),
      );
    } catch (error) {
      await service.delete(record.id);
      throw error;
    }
    return record;
  }

  async removeWitnessDocument(witnessId: number, attachmentId: string): Promise<void> {
    await this.db.transaction((tx) =>
      new LendingRepository(tx).unlinkWitnessAttachment(witnessId, attachmentId),
    );
    await this.attachmentsService().delete(attachmentId);
  }

  // Loan documents

  async attachLoanDocument(
    id: number,
    data: Bytes,
    mimeType: string,
    label: DocumentLabel,
    note?: string,
  ): Promise<AttachmentRecord> {
    if (!DOCUMENT_LABELS.includes(label)) throw new LendingError('Choose what this document is.', 'invalid');
    const n = text(note, 200, 'the note');
    await this.loanRecord(this.db, id);
    const record = await translate(() => this.investments.attach(id, data, mimeType));
    await this.db.transaction((tx) => new LendingRepository(tx).labelLoanAttachment(id, record.id, label, n));
    return record;
  }

  async relabelLoanDocument(
    id: number,
    attachmentId: string,
    label: DocumentLabel,
    note?: string,
  ): Promise<void> {
    if (!DOCUMENT_LABELS.includes(label)) throw new LendingError('Choose what this document is.', 'invalid');
    const n = text(note, 200, 'the note');
    await this.db.transaction((tx) =>
      new LendingRepository(tx).labelLoanAttachment(id, attachmentId, label, n),
    );
  }

  async removeLoanDocument(id: number, attachmentId: string): Promise<void> {
    await this.investments.removeAttachment(id, attachmentId);
  }

  async readDocument(attachmentId: string): Promise<{ record: AttachmentRecord; data: Bytes }> {
    return this.attachmentsService().read(attachmentId);
  }
}
