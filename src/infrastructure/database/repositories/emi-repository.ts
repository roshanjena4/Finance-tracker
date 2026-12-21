import type { LedgerDate } from '@/domain/accounting/types';
import type { EmiType, InstalmentStatus, PlanStatus } from '@/domain/emi/schedule';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export type EmiDocumentLabel = 'invoice' | 'agreement' | 'bank_document' | 'receipt' | 'other';
export const EMI_DOCUMENT_LABELS: readonly EmiDocumentLabel[] = [
  'invoice',
  'agreement',
  'bank_document',
  'receipt',
  'other',
];

export type EmiEventKind =
  | 'created'
  | 'down_payment'
  | 'paid'
  | 'payment_undone'
  | 'bounced'
  | 'charge'
  | 'rescheduled'
  | 'prepayment'
  | 'revised'
  | 'edited'
  | 'closed_early';

const EVENT_KINDS: readonly EmiEventKind[] = [
  'created',
  'down_payment',
  'paid',
  'payment_undone',
  'bounced',
  'charge',
  'rescheduled',
  'prepayment',
  'revised',
  'edited',
  'closed_early',
];

export interface EmiPlanFields {
  name: string;
  emiType: EmiType;
  lender: string | null;
  purchaseDate: LedgerDate;
  price: number;
  downPayment: number;
  categoryId: number;
  sourceAccountId: number;
  paymentMethodId: number;
  emi: number;
  tenure: number;
  firstDueDate: LedgerDate;
  payDay: number;
  annualRateBps: number | null;
  totalInterest: number | null;
  processingFee: number | null;
  otherCharges: number | null;
  notes: string | null;
}

export interface EmiReminderSettings {
  on: boolean;
  paused: boolean;
  /** Days before each due date, from REMINDER_DAY_CHOICES, stored as "1,3". */
  days: string;
  /** "HH:MM", local time. */
  time: string;
  overdueDaily: boolean;
}

export interface EmiPlanRecord extends EmiPlanFields {
  id: number;
  downPaymentTransactionId: number | null;
  status: PlanStatus;
  closedOn: LedgerDate | null;
  reminders: EmiReminderSettings;
  createdAt: string;
}

export interface EmiInstalmentRecord {
  id: number;
  planId: number;
  number: number;
  originalDueDate: LedgerDate;
  dueDate: LedgerDate;
  amount: number;
  status: InstalmentStatus;
  paidOn: LedgerDate | null;
  transactionId: number | null;
  reference: string | null;
  note: string | null;
}

export interface EmiEventRecord {
  id: number;
  planId: number;
  instalmentId: number | null;
  kind: EmiEventKind;
  date: LedgerDate;
  amount: number | null;
  transactionId: number | null;
  outstandingDelta: number;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface EmiAttachmentLink {
  attachmentId: string;
  label: EmiDocumentLabel;
  note: string | null;
}

function oneOf<T extends string>(value: string, allowed: readonly T[], column: string): T {
  const match = allowed.find((a) => a === value);
  if (match === undefined) throw new DatabaseError(`Unexpected value in ${column}.`);
  return match;
}

const PLAN_COLUMNS = `id, name, emi_type, lender, purchase_date, price_paise, down_payment_paise,
  down_payment_transaction_id, category_id, source_account_id, payment_method_id, emi_paise, tenure,
  first_due_date, pay_day, annual_rate_bps, total_interest_paise, processing_fee_paise,
  other_charges_paise, status, closed_on, notes, reminders_on, reminders_paused, reminder_days,
  reminder_time, overdue_daily, created_at`;

function toPlan(row: SqlRow): EmiPlanRecord {
  return {
    id: readInteger(row, 'id'),
    name: readString(row, 'name'),
    emiType: oneOf(readString(row, 'emi_type'), ['bank_loan', 'merchant'] as const, 'emi_type'),
    lender: readNullableString(row, 'lender'),
    purchaseDate: readString(row, 'purchase_date'),
    price: readInteger(row, 'price_paise'),
    downPayment: readInteger(row, 'down_payment_paise'),
    downPaymentTransactionId: readNullableInteger(row, 'down_payment_transaction_id'),
    categoryId: readInteger(row, 'category_id'),
    sourceAccountId: readInteger(row, 'source_account_id'),
    paymentMethodId: readInteger(row, 'payment_method_id'),
    emi: readInteger(row, 'emi_paise'),
    tenure: readInteger(row, 'tenure'),
    firstDueDate: readString(row, 'first_due_date'),
    payDay: readInteger(row, 'pay_day'),
    annualRateBps: readNullableInteger(row, 'annual_rate_bps'),
    totalInterest: readNullableInteger(row, 'total_interest_paise'),
    processingFee: readNullableInteger(row, 'processing_fee_paise'),
    otherCharges: readNullableInteger(row, 'other_charges_paise'),
    status: oneOf(readString(row, 'status'), ['active', 'completed', 'closed_early'] as const, 'status'),
    closedOn: readNullableString(row, 'closed_on'),
    notes: readNullableString(row, 'notes'),
    reminders: {
      on: readInteger(row, 'reminders_on') === 1,
      paused: readInteger(row, 'reminders_paused') === 1,
      days: readString(row, 'reminder_days'),
      time: readString(row, 'reminder_time'),
      overdueDaily: readInteger(row, 'overdue_daily') === 1,
    },
    createdAt: readString(row, 'created_at'),
  };
}

const INSTALMENT_STATUSES: readonly InstalmentStatus[] = [
  'pending',
  'paid',
  'bounced',
  'replaced',
  'cancelled',
];

function toInstalment(row: SqlRow): EmiInstalmentRecord {
  return {
    id: readInteger(row, 'id'),
    planId: readInteger(row, 'plan_id'),
    number: readInteger(row, 'number'),
    originalDueDate: readString(row, 'original_due_date'),
    dueDate: readString(row, 'due_date'),
    amount: readInteger(row, 'amount_paise'),
    status: oneOf(readString(row, 'status'), INSTALMENT_STATUSES, 'status'),
    paidOn: readNullableString(row, 'paid_on'),
    transactionId: readNullableInteger(row, 'transaction_id'),
    reference: readNullableString(row, 'reference'),
    note: readNullableString(row, 'note'),
  };
}

function parseDetails(value: string | null): Record<string, unknown> {
  if (value === null) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toEvent(row: SqlRow): EmiEventRecord {
  return {
    id: readInteger(row, 'id'),
    planId: readInteger(row, 'plan_id'),
    instalmentId: readNullableInteger(row, 'instalment_id'),
    kind: oneOf(readString(row, 'kind'), EVENT_KINDS, 'kind'),
    date: readString(row, 'event_date'),
    amount: readNullableInteger(row, 'amount_paise'),
    transactionId: readNullableInteger(row, 'transaction_id'),
    outstandingDelta: readInteger(row, 'outstanding_delta_paise'),
    details: parseDetails(readNullableString(row, 'details')),
    createdAt: readString(row, 'created_at'),
  };
}

/** EMI plans, their instalments, activity and documents (migration 10). */
export class EmiRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insertPlan(input: EmiPlanFields & { reminders: EmiReminderSettings; now: string }): Promise<number> {
    const r = await this.db.run(
      `INSERT INTO loan_emi_plans (name, emi_type, lender, purchase_date, price_paise, down_payment_paise,
         category_id, source_account_id, payment_method_id, emi_paise, tenure, first_due_date, pay_day,
         annual_rate_bps, total_interest_paise, processing_fee_paise, other_charges_paise, notes,
         reminders_on, reminders_paused, reminder_days, reminder_time, overdue_daily, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.name,
        input.emiType,
        input.lender,
        input.purchaseDate,
        input.price,
        input.downPayment,
        input.categoryId,
        input.sourceAccountId,
        input.paymentMethodId,
        input.emi,
        input.tenure,
        input.firstDueDate,
        input.payDay,
        input.annualRateBps,
        input.totalInterest,
        input.processingFee,
        input.otherCharges,
        input.notes,
        input.reminders.on ? 1 : 0,
        input.reminders.paused ? 1 : 0,
        input.reminders.days,
        input.reminders.time,
        input.reminders.overdueDaily ? 1 : 0,
        input.now,
        input.now,
      ],
    );
    if (r.lastInsertId === null) throw new DatabaseError('The EMI plan was not created.');
    return r.lastInsertId;
  }

  async updatePlan(
    id: number,
    fields: Pick<
      EmiPlanFields,
      | 'name'
      | 'lender'
      | 'categoryId'
      | 'emi'
      | 'payDay'
      | 'annualRateBps'
      | 'totalInterest'
      | 'processingFee'
      | 'otherCharges'
      | 'notes'
    >,
    now: string,
  ): Promise<void> {
    await this.db.run(
      `UPDATE loan_emi_plans SET name = ?, lender = ?, category_id = ?, emi_paise = ?, pay_day = ?,
         annual_rate_bps = ?, total_interest_paise = ?, processing_fee_paise = ?, other_charges_paise = ?,
         notes = ?, updated_at = ? WHERE id = ?`,
      [
        fields.name,
        fields.lender,
        fields.categoryId,
        fields.emi,
        fields.payDay,
        fields.annualRateBps,
        fields.totalInterest,
        fields.processingFee,
        fields.otherCharges,
        fields.notes,
        now,
        id,
      ],
    );
  }

  async setDownPaymentTransaction(id: number, transactionId: number | null, now: string): Promise<void> {
    await this.db.run(
      'UPDATE loan_emi_plans SET down_payment_transaction_id = ?, updated_at = ? WHERE id = ?',
      [transactionId, now, id],
    );
  }

  async setStatus(id: number, status: PlanStatus, closedOn: LedgerDate | null, now: string): Promise<void> {
    await this.db.run('UPDATE loan_emi_plans SET status = ?, closed_on = ?, updated_at = ? WHERE id = ?', [
      status,
      closedOn,
      now,
      id,
    ]);
  }

  async setReminders(id: number, r: EmiReminderSettings, now: string): Promise<void> {
    await this.db.run(
      `UPDATE loan_emi_plans SET reminders_on = ?, reminders_paused = ?, reminder_days = ?, reminder_time = ?,
         overdue_daily = ?, updated_at = ? WHERE id = ?`,
      [r.on ? 1 : 0, r.paused ? 1 : 0, r.days, r.time, r.overdueDaily ? 1 : 0, now, id],
    );
  }

  async setTenure(id: number, tenure: number, emi: number, now: string): Promise<void> {
    await this.db.run('UPDATE loan_emi_plans SET tenure = ?, emi_paise = ?, updated_at = ? WHERE id = ?', [
      tenure,
      emi,
      now,
      id,
    ]);
  }

  async deletePlan(id: number): Promise<void> {
    await this.db.run('DELETE FROM loan_emi_plans WHERE id = ?', [id]);
  }

  async plan(id: number): Promise<EmiPlanRecord | null> {
    const [row] = await this.db.query(`SELECT ${PLAN_COLUMNS} FROM loan_emi_plans WHERE id = ?`, [id]);
    return row ? toPlan(row) : null;
  }

  async plans(): Promise<EmiPlanRecord[]> {
    return (
      await this.db.query(`SELECT ${PLAN_COLUMNS} FROM loan_emi_plans ORDER BY purchase_date DESC, id DESC`)
    ).map(toPlan);
  }

  // Instalments

  async insertInstalment(input: {
    planId: number;
    number: number;
    dueDate: LedgerDate;
    amount: number;
    now: string;
  }): Promise<number> {
    const r = await this.db.run(
      `INSERT INTO loan_emi_instalments (plan_id, number, original_due_date, due_date, amount_paise, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [input.planId, input.number, input.dueDate, input.dueDate, input.amount, input.now, input.now],
    );
    if (r.lastInsertId === null) throw new DatabaseError('The instalment was not created.');
    return r.lastInsertId;
  }

  async instalments(planId: number): Promise<EmiInstalmentRecord[]> {
    return (
      await this.db.query(
        `SELECT id, plan_id, number, original_due_date, due_date, amount_paise, status, paid_on, transaction_id, reference, note
         FROM loan_emi_instalments WHERE plan_id = ? ORDER BY number, id`,
        [planId],
      )
    ).map(toInstalment);
  }

  async instalment(id: number): Promise<EmiInstalmentRecord | null> {
    const [row] = await this.db.query(
      `SELECT id, plan_id, number, original_due_date, due_date, amount_paise, status, paid_on, transaction_id, reference, note
       FROM loan_emi_instalments WHERE id = ?`,
      [id],
    );
    return row ? toInstalment(row) : null;
  }

  /**
   * Marks an unpaid instalment paid. Returns false when it was not unpaid any more (a second tap
   * or another screen got there first), so the caller can roll back.
   */
  async markPaid(
    id: number,
    input: {
      paidOn: LedgerDate;
      transactionId: number;
      reference: string | null;
      note: string | null;
      now: string;
    },
  ): Promise<boolean> {
    const r = await this.db.run(
      `UPDATE loan_emi_instalments SET status = 'paid', paid_on = ?, transaction_id = ?, reference = ?, note = ?, updated_at = ?
       WHERE id = ? AND status IN ('pending', 'bounced')`,
      [input.paidOn, input.transactionId, input.reference, input.note, input.now, id],
    );
    return r.changes === 1;
  }

  async markUnpaid(id: number, now: string): Promise<boolean> {
    const r = await this.db.run(
      `UPDATE loan_emi_instalments SET status = 'pending', paid_on = NULL, transaction_id = NULL, reference = NULL,
         note = NULL, updated_at = ? WHERE id = ? AND status = 'paid'`,
      [now, id],
    );
    return r.changes === 1;
  }

  async markBounced(id: number, now: string): Promise<boolean> {
    const r = await this.db.run(
      `UPDATE loan_emi_instalments SET status = 'bounced', updated_at = ? WHERE id = ? AND status IN ('pending', 'bounced')`,
      [now, id],
    );
    return r.changes === 1;
  }

  async setDueDate(id: number, dueDate: LedgerDate, now: string): Promise<void> {
    await this.db.run('UPDATE loan_emi_instalments SET due_date = ?, updated_at = ? WHERE id = ?', [
      dueDate,
      now,
      id,
    ]);
  }

  async setAmount(id: number, amount: number, now: string): Promise<void> {
    await this.db.run('UPDATE loan_emi_instalments SET amount_paise = ?, updated_at = ? WHERE id = ?', [
      amount,
      now,
      id,
    ]);
  }

  /** Retires unpaid instalments (a revised schedule or an early closure). */
  async retire(ids: readonly number[], status: 'replaced' | 'cancelled', now: string): Promise<void> {
    for (const id of ids)
      await this.db.run(
        `UPDATE loan_emi_instalments SET status = ?, updated_at = ? WHERE id = ? AND status IN ('pending', 'bounced')`,
        [status, now, id],
      );
  }

  // Activity

  async addEvent(input: {
    planId: number;
    instalmentId?: number | null;
    kind: EmiEventKind;
    date: LedgerDate;
    amount?: number | null;
    transactionId?: number | null;
    outstandingDelta?: number;
    details?: Record<string, unknown> | null;
    now: string;
  }): Promise<number> {
    const r = await this.db.run(
      `INSERT INTO loan_emi_events (plan_id, instalment_id, kind, event_date, amount_paise, transaction_id,
         outstanding_delta_paise, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.planId,
        input.instalmentId ?? null,
        input.kind,
        input.date,
        input.amount ?? null,
        input.transactionId ?? null,
        input.outstandingDelta ?? 0,
        input.details ? JSON.stringify(input.details) : null,
        input.now,
      ],
    );
    if (r.lastInsertId === null) throw new DatabaseError('The EMI activity was not recorded.');
    return r.lastInsertId;
  }

  async events(planId: number): Promise<EmiEventRecord[]> {
    return (
      await this.db.query(
        `SELECT id, plan_id, instalment_id, kind, event_date, amount_paise, transaction_id, outstanding_delta_paise, details, created_at
         FROM loan_emi_events WHERE plan_id = ? ORDER BY event_date, id`,
        [planId],
      )
    ).map(toEvent);
  }

  /** Detaches a transaction from its event (a payment that was undone keeps its history). */
  async clearEventTransaction(transactionId: number): Promise<void> {
    await this.db.run('UPDATE loan_emi_events SET transaction_id = NULL WHERE transaction_id = ?', [
      transactionId,
    ]);
  }

  /** What is still to pay on every plan at the end of a date (or now). */
  async outstandingAsOf(asOf?: LedgerDate): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(outstanding_delta_paise), 0) AS total FROM loan_emi_events
       WHERE (? IS NULL OR event_date <= ?)`,
      [asOf ?? null, asOf ?? null],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  async outstandingOf(planId: number): Promise<number> {
    const [row] = await this.db.query(
      'SELECT COALESCE(SUM(outstanding_delta_paise), 0) AS total FROM loan_emi_events WHERE plan_id = ?',
      [planId],
    );
    return row ? readInteger(row, 'total') : 0;
  }

  /** The plan a transaction belongs to, if it was recorded by an EMI plan. */
  async planOfTransaction(transactionId: number): Promise<number | null> {
    const [row] = await this.db.query(
      `SELECT plan_id FROM loan_emi_events WHERE transaction_id = ?
       UNION SELECT plan_id FROM loan_emi_instalments WHERE transaction_id = ?
       UNION SELECT id AS plan_id FROM loan_emi_plans WHERE down_payment_transaction_id = ?
       LIMIT 1`,
      [transactionId, transactionId, transactionId],
    );
    return row ? readInteger(row, 'plan_id') : null;
  }

  // Documents

  async linkAttachment(
    planId: number,
    attachmentId: string,
    label: EmiDocumentLabel,
    note: string | null,
    now: string,
  ): Promise<void> {
    await this.db.run(
      'INSERT INTO loan_emi_attachments (plan_id, attachment_id, label, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [planId, attachmentId, label, note, now],
    );
  }

  async unlinkAttachment(planId: number, attachmentId: string): Promise<boolean> {
    const r = await this.db.run('DELETE FROM loan_emi_attachments WHERE plan_id = ? AND attachment_id = ?', [
      planId,
      attachmentId,
    ]);
    return r.changes === 1;
  }

  async attachments(planId: number): Promise<EmiAttachmentLink[]> {
    return (
      await this.db.query(
        'SELECT attachment_id, label, note FROM loan_emi_attachments WHERE plan_id = ? ORDER BY created_at, attachment_id',
        [planId],
      )
    ).map((row) => ({
      attachmentId: readString(row, 'attachment_id'),
      label: oneOf(readString(row, 'label'), EMI_DOCUMENT_LABELS, 'label'),
      note: readNullableString(row, 'note'),
    }));
  }
}
