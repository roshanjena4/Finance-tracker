import dayjs from 'dayjs';
import { isLedgerDate } from '@/domain/accounting/journal';
import { naturalBalance } from '@/domain/accounting/types';
import { closedStatementDates, dayAfter, dueDateFor, statementDateAfterMonths } from '@/domain/cards/cycles';
import { emiSchedule, estimateMinimumDue } from '@/domain/cards/emi';
import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { ChargeKind } from '@/domain/transactions/types';
import type { SqlDriver, SqlExecutor } from '@/infrastructure/database/driver';
import {
  AccountRepository,
  type AccountRecord,
} from '@/infrastructure/database/repositories/account-repository';
import {
  CardRepository,
  type EmiInstallmentRecord,
  type EmiPlanRecord,
  type RewardEntryRecord,
  type StatementRecord,
} from '@/infrastructure/database/repositories/card-repository';
import { LedgerRepository } from '@/infrastructure/database/repositories/ledger-repository';
import { PaymentMethodRepository } from '@/infrastructure/database/repositories/payment-method-repository';
import { TransactionRepository } from '@/infrastructure/database/repositories/transaction-repository';
import type { FileStore } from '@/infrastructure/storage/file-store';
import { TransactionService } from './transaction-service';

export type { EmiInstallmentRecord, EmiPlanRecord, RewardEntryRecord, StatementRecord };

export class CardError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-found' | 'not-a-card' | 'invalid' | 'reviewed' | 'billed' | 'no-method',
  ) {
    super(message);
    this.name = 'CardError';
  }
}

export interface StatementFigures {
  statement: StatementRecord;
  /** Total due on this statement: what was owed on the statement date, less EMI principal not yet billed. */
  totalDue: number;
  /** Payments, refunds and cashback received after the statement date (up to the next statement, or today). */
  paid: number;
  /** What is still due on this statement. Never below zero. */
  remaining: number;
  /** EMI instalments billed on this statement (principal, interest, GST). */
  emiDue: number;
  /** The bank's minimum due once entered at review, otherwise an estimate. */
  minimumDue: number;
  minimumIsEstimate: boolean;
  minimumRemaining: number;
  overdue: boolean;
}

export interface CardSummary {
  card: AccountRecord;
  creditLimit: number;
  /** What the card owes now (negative when it is in credit). */
  used: number;
  /** Credit limit − used credit (MASTER_REQUIREMENTS §10). The limit itself is never money. */
  available: number;
  latest: StatementFigures | null;
  /** Spending since the last statement (net of credits beyond the statement due), excluding unbilled EMI. */
  unbilled: number;
  /** EMI principal still to be billed in later statements. */
  emiUnbilled: number;
  rewardPoints: number;
  /** 1 when the latest statement is waiting for review, otherwise 0. */
  statementsToReview: number;
}

export interface ReviewInput {
  /** The minimum due printed on the bank's statement. */
  minimumDue: number;
  /** Fees or interest on the bank's statement that were not recorded. Posted on the statement date. */
  charges: {
    chargeKind: Exclude<ChargeKind, 'emi_interest'>;
    amount: number;
    categoryId: number;
    description?: string;
  }[];
  /** Category for EMI interest and GST posted with this statement. Required when there is any. */
  emiCategoryId?: number;
}

/**
 * Credit cards (MASTER_REQUIREMENTS §10): statements, dues, EMIs and rewards. Every figure is
 * calculated from the ledger and the transaction records; nothing is cached, so a figure can never
 * disagree with the ledger. Product decisions (14 December 2026): statements are generated
 * automatically and reviewed; the minimum due is entered from the bank's statement; EMI interest
 * comes from the plan's schedule and is posted when its statement is reviewed.
 */
export class CreditCardService {
  private readonly transactions: TransactionService;

  constructor(
    private readonly db: SqlDriver,
    files: FileStore,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.transactions = new TransactionService(db, files, now);
  }

  private iso(): string {
    return new Date(this.now()).toISOString();
  }

  private async card(
    tx: SqlExecutor,
    cardId: number,
  ): Promise<AccountRecord & { statementDay: number; dueDay: number; creditLimit: number }> {
    const card = await new AccountRepository(tx).get(cardId);
    if (!card) throw new CardError('This card no longer exists.', 'not-found');
    if (
      card.kind !== 'credit_card' ||
      card.statementDay === null ||
      card.dueDay === null ||
      card.creditLimit === null
    ) {
      throw new CardError('This account is not a credit card.', 'not-a-card');
    }
    return { ...card, statementDay: card.statementDay, dueDay: card.dueDay, creditLimit: card.creditLimit };
  }

  private async owedAsOf(tx: SqlExecutor, card: AccountRecord, asOf?: string): Promise<number> {
    return naturalBalance('liability', await new LedgerRepository(tx).rawBalance(card.ledgerAccountId, asOf));
  }

  /** Records statements whose statement day has passed. Safe to call any number of times. */
  async syncStatements(cardId: number, today: string): Promise<number> {
    return this.db.transaction(async (tx) => {
      const card = await this.card(tx, cardId);
      const repo = new CardRepository(tx);
      const latest = await repo.latestStatement(cardId);
      const ends = closedStatementDates({
        start: card.openingDate,
        statementDay: card.statementDay,
        lastEnd: latest?.periodEnd ?? null,
        today,
      });
      let start = latest ? dayAfter(latest.periodEnd) : card.openingDate;
      for (const end of ends) {
        await repo.insertStatement({
          cardId,
          start,
          end,
          due: dueDateFor(end, card.dueDay),
          now: this.iso(),
        });
        start = dayAfter(end);
      }
      return ends.length;
    });
  }

  async syncAll(today: string): Promise<void> {
    const cards = (await new AccountRepository(this.db).list()).filter(
      (a) => a.kind === 'credit_card' && a.isActive,
    );
    for (const card of cards) await this.syncStatements(card.id, today);
  }

  private async figures(
    tx: SqlExecutor,
    card: AccountRecord,
    statement: StatementRecord,
    today: string,
  ): Promise<StatementFigures> {
    const repo = new CardRepository(tx);
    const owed = await this.owedAsOf(tx, card, statement.periodEnd);
    const totalDue = Math.max(0, owed - (await repo.unbilledEmiPrincipal(card.id, statement.periodEnd)));
    const next = await repo.nextStatement(card.id, statement.periodEnd);
    const paid = await repo.creditsBetween(card.id, statement.periodEnd, next?.periodEnd ?? today);
    const remaining = Math.max(0, totalDue - paid);
    const emiDue = (await repo.installmentsOnStatement(card.id, statement.periodEnd)).reduce(
      (s, i) => s + i.principal + i.interest + i.gst,
      0,
    );
    const minimumIsEstimate = statement.minimumDue === null;
    const minimumDue = statement.minimumDue ?? estimateMinimumDue(totalDue, Math.min(emiDue, totalDue));
    return {
      statement,
      totalDue,
      paid,
      remaining,
      emiDue,
      minimumDue,
      minimumIsEstimate,
      minimumRemaining: Math.max(0, minimumDue - paid),
      overdue: remaining > 0 && today > statement.dueDate && next === null,
    };
  }

  /** The card's dashboard figures (MASTER_REQUIREMENTS §10), after recording any closed statements. */
  async summary(cardId: number, today: string): Promise<CardSummary> {
    await this.syncStatements(cardId, today);
    const card = await this.card(this.db, cardId);
    const repo = new CardRepository(this.db);
    const used = await this.owedAsOf(this.db, card);
    const latestRecord = await repo.latestStatement(cardId);
    const latest = latestRecord ? await this.figures(this.db, card, latestRecord, today) : null;
    const emiUnbilled = await repo.unbilledEmiPrincipal(cardId, today);
    return {
      card,
      creditLimit: card.creditLimit,
      used,
      available: card.creditLimit - used,
      latest,
      unbilled: used - emiUnbilled - (latest?.remaining ?? 0),
      emiUnbilled,
      rewardPoints: await repo.rewardBalance(cardId),
      // Only the latest statement asks for review; older ones are history.
      statementsToReview: latestRecord?.reviewedAt === null ? 1 : 0,
    };
  }

  async statements(cardId: number, today: string): Promise<StatementFigures[]> {
    const card = await this.card(this.db, cardId);
    const out: StatementFigures[] = [];
    for (const s of await new CardRepository(this.db).statements(cardId))
      out.push(await this.figures(this.db, card, s, today));
    return out;
  }

  async statementDetail(statementId: number, today: string) {
    const repo = new CardRepository(this.db);
    const statement = await repo.statement(statementId);
    if (!statement) throw new CardError('This statement no longer exists.', 'not-found');
    const card = await this.card(this.db, statement.cardAccountId);
    return {
      card,
      figures: await this.figures(this.db, card, statement, today),
      installments: await repo.installmentsOnStatement(card.id, statement.periodEnd),
    };
  }

  /**
   * Confirms a statement against the bank's: posts any charges the bank added and the EMI
   * interest for this statement (both dated on the statement date), and records the minimum due.
   * All of it is saved together, or none of it.
   */
  async reviewStatement(statementId: number, input: ReviewInput, today: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new CardRepository(tx);
      const statement = await repo.statement(statementId);
      if (!statement) throw new CardError('This statement no longer exists.', 'not-found');
      if (statement.reviewedAt !== null)
        throw new CardError('This statement has already been reviewed.', 'reviewed');
      const card = await this.card(tx, statement.cardAccountId);
      const method = (await new PaymentMethodRepository(tx).list()).find(
        (m) => m.kind === 'credit_card' && m.isEnabled,
      );
      if (!method)
        throw new CardError('Turn on a credit card payment method in Settings first.', 'no-method');

      for (const charge of input.charges) {
        if (!Number.isSafeInteger(charge.amount) || charge.amount <= 0 || charge.amount > MAX_ABS_PAISE) {
          throw new CardError('Enter each charge as an amount more than ₹0.', 'invalid');
        }
        await this.transactions.createIn(tx, {
          type: 'card_charge',
          date: statement.periodEnd,
          amount: charge.amount,
          accountId: card.id,
          categoryId: charge.categoryId,
          chargeKind: charge.chargeKind,
          paymentMethodId: method.id,
          description: charge.description,
        });
      }

      for (const installment of await repo.installmentsOnStatement(card.id, statement.periodEnd)) {
        const amount = installment.interest + installment.gst;
        if (installment.chargeTransactionId !== null || amount === 0) continue;
        if (input.emiCategoryId === undefined)
          throw new CardError('Choose a category for EMI interest.', 'invalid');
        const chargeId = await this.transactions.createIn(tx, {
          type: 'card_charge',
          date: statement.periodEnd,
          amount,
          accountId: card.id,
          categoryId: input.emiCategoryId,
          chargeKind: 'emi_interest',
          paymentMethodId: method.id,
          description: `EMI interest and GST: ${installment.planDescription}, ${String(installment.number)}`,
        });
        await repo.setInstallmentCharge(installment.id, chargeId);
      }

      const figures = await this.figures(tx, card, statement, today);
      if (
        !Number.isSafeInteger(input.minimumDue) ||
        input.minimumDue < 0 ||
        input.minimumDue > figures.totalDue
      ) {
        throw new CardError('The minimum due must be between ₹0 and the total due.', 'invalid');
      }
      await repo.markReviewed(statementId, input.minimumDue, this.iso());
    });
  }

  // EMI plans

  async createEmiPlan(input: {
    cardId: number;
    description: string;
    principal: number;
    months: number;
    annualRateBps: number;
    gstRateBps: number;
    firstStatementDate: string;
    purchaseTransactionId?: number | null;
  }): Promise<number> {
    const description = input.description.trim();
    if (description.length < 1 || description.length > 100)
      throw new CardError('Describe the purchase in up to 100 characters.', 'invalid');
    if (!isLedgerDate(input.firstStatementDate))
      throw new CardError('Choose the first statement.', 'invalid');
    let schedule;
    try {
      schedule = emiSchedule(input);
    } catch (error) {
      throw new CardError(error instanceof Error ? error.message : 'The plan is not valid.', 'invalid');
    }
    return this.db.transaction(async (tx) => {
      const card = await this.card(tx, input.cardId);
      if (input.purchaseTransactionId != null) {
        const purchase = await new TransactionRepository(tx).get(input.purchaseTransactionId);
        if (
          purchase?.status !== 'active' ||
          purchase.accountId !== card.id ||
          purchase.type !== 'expense' ||
          purchase.amount < input.principal
        ) {
          throw new CardError('Choose a purchase on this card of at least the EMI amount.', 'invalid');
        }
      }
      const repo = new CardRepository(tx);
      const planId = await repo.insertPlan({
        cardAccountId: card.id,
        description,
        principal: input.principal,
        months: input.months,
        annualRateBps: input.annualRateBps,
        gstRateBps: input.gstRateBps,
        firstStatementDate: input.firstStatementDate,
        purchaseTransactionId: input.purchaseTransactionId ?? null,
        now: this.iso(),
      });
      for (const item of schedule) {
        await repo.insertInstallment({
          planId,
          number: item.number,
          statementDate: statementDateAfterMonths(
            input.firstStatementDate,
            card.statementDay,
            item.number - 1,
          ),
          principal: item.principal,
          interest: item.interest,
          gst: item.gst,
        });
      }
      return planId;
    });
  }

  async emiPlans(cardId: number, today: string) {
    const repo = new CardRepository(this.db);
    const out = [];
    for (const plan of await repo.plans(cardId)) {
      const installments = await repo.installments(plan.id);
      const billed = installments.filter((i) => i.statementDate < today);
      out.push({
        plan,
        installments,
        billedCount: billed.length,
        principalRemaining: plan.principal - billed.reduce((s, i) => s + i.principal, 0),
      });
    }
    return out;
  }

  /** A plan can be removed only while none of its interest has been posted. */
  async deleteEmiPlan(planId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new CardRepository(tx);
      if (!(await repo.plan(planId))) return;
      if ((await repo.installments(planId)).some((i) => i.chargeTransactionId !== null)) {
        throw new CardError(
          'Interest from this plan is already recorded, so it cannot be removed.',
          'billed',
        );
      }
      await repo.deletePlan(planId);
    });
  }

  // Rewards

  async addRewardPoints(input: {
    cardId: number;
    date: string;
    points: number;
    note?: string;
  }): Promise<void> {
    if (!Number.isSafeInteger(input.points) || input.points === 0 || Math.abs(input.points) > 1_000_000_000) {
      throw new CardError('Enter the points earned, or a negative number for points used.', 'invalid');
    }
    if (!isLedgerDate(input.date)) throw new CardError('Choose a valid date.', 'invalid');
    await this.db.transaction(async (tx) => {
      await this.card(tx, input.cardId);
      await new CardRepository(tx).insertReward({
        cardId: input.cardId,
        date: input.date,
        points: input.points,
        note: input.note?.trim() ? input.note.trim() : null,
        now: this.iso(),
      });
    });
  }

  async rewards(cardId: number): Promise<{ balance: number; entries: RewardEntryRecord[] }> {
    const repo = new CardRepository(this.db);
    return { balance: await repo.rewardBalance(cardId), entries: await repo.rewards(cardId) };
  }

  /** Days until a due date (negative when it has passed). */
  static daysUntil(date: string, today: string): number {
    return dayjs(date).diff(dayjs(today), 'day');
  }
}
