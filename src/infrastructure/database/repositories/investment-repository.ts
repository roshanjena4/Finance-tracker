import { INVESTMENT_TYPES, type InvestmentType, type Metal } from '@/domain/investments/types';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export interface InvestmentRecord {
  id: number;
  type: InvestmentType;
  name: string;
  institution: string | null;
  symbol: string | null;
  personId: number | null;
  personName: string | null;
  ledgerAccountId: number;
  status: 'active' | 'closed';
  openedOn: string;
  closedOn: string | null;
  metal: Metal | null;
  purity: string | null;
  weightMg: number | null;
  ratePerGramPaise: number | null;
  makingChargesPaise: number | null;
  gstPaise: number | null;
  interestRateBps: number | null;
  maturityDate: string | null;
  maturityAmountPaise: number | null;
  installmentPaise: number | null;
  expectedRepaymentDate: string | null;
  notes: string | null;
}

/** The fields a person sets; everything else is derived. */
export type InvestmentDetails = Omit<
  InvestmentRecord,
  'id' | 'ledgerAccountId' | 'status' | 'closedOn' | 'personName'
>;

export type IpoStatus =
  | 'applied'
  | 'amount_blocked'
  | 'allotted'
  | 'partially_allotted'
  | 'not_allotted'
  | 'refund_pending'
  | 'refund_received'
  | 'listed_holding';
export const IPO_STATUSES: readonly IpoStatus[] = [
  'applied',
  'amount_blocked',
  'allotted',
  'partially_allotted',
  'not_allotted',
  'refund_pending',
  'refund_received',
  'listed_holding',
];

export interface IpoRecord {
  id: number;
  company: string;
  ipoName: string | null;
  applicationDate: string;
  accountId: number;
  accountName: string;
  appliedAmount: number;
  mandateReference: string | null;
  status: IpoStatus;
  allottedUnits: number | null;
  allotmentPricePaise: number | null;
  allotmentDate: string | null;
  listingPricePaise: number | null;
  investmentId: number | null;
  notes: string | null;
}

const INV_COLUMNS = `i.id, i.type, i.name, i.institution, i.symbol, i.person_id, p.name AS person_name, i.ledger_account_id, i.status,
  i.opened_on, i.closed_on, i.metal, i.purity, i.weight_mg, i.rate_per_gram_paise, i.making_charges_paise, i.gst_paise,
  i.interest_rate_bps, i.maturity_date, i.maturity_amount_paise, i.installment_paise, i.expected_repayment_date, i.notes`;

function toInvestment(row: SqlRow): InvestmentRecord {
  const type = INVESTMENT_TYPES.find((t) => t === readString(row, 'type'));
  const status = readString(row, 'status');
  const metal = readNullableString(row, 'metal');
  if (!type || (status !== 'active' && status !== 'closed'))
    throw new DatabaseError('Unexpected investment values.');
  return {
    id: readInteger(row, 'id'),
    type,
    name: readString(row, 'name'),
    institution: readNullableString(row, 'institution'),
    symbol: readNullableString(row, 'symbol'),
    personId: readNullableInteger(row, 'person_id'),
    personName: readNullableString(row, 'person_name'),
    ledgerAccountId: readInteger(row, 'ledger_account_id'),
    status,
    openedOn: readString(row, 'opened_on'),
    closedOn: readNullableString(row, 'closed_on'),
    metal: metal === 'gold' || metal === 'silver' ? metal : null,
    purity: readNullableString(row, 'purity'),
    weightMg: readNullableInteger(row, 'weight_mg'),
    ratePerGramPaise: readNullableInteger(row, 'rate_per_gram_paise'),
    makingChargesPaise: readNullableInteger(row, 'making_charges_paise'),
    gstPaise: readNullableInteger(row, 'gst_paise'),
    interestRateBps: readNullableInteger(row, 'interest_rate_bps'),
    maturityDate: readNullableString(row, 'maturity_date'),
    maturityAmountPaise: readNullableInteger(row, 'maturity_amount_paise'),
    installmentPaise: readNullableInteger(row, 'installment_paise'),
    expectedRepaymentDate: readNullableString(row, 'expected_repayment_date'),
    notes: readNullableString(row, 'notes'),
  };
}

const IPO_COLUMNS = `o.id, o.company, o.ipo_name, o.application_date, o.account_id, a.name AS account_name, o.applied_amount_paise,
  o.mandate_reference, o.status, o.allotted_units, o.allotment_price_paise, o.allotment_date, o.listing_price_paise,
  o.investment_id, o.notes`;

function toIpo(row: SqlRow): IpoRecord {
  const status = IPO_STATUSES.find((s) => s === readString(row, 'status'));
  if (!status) throw new DatabaseError('Unexpected IPO status.');
  return {
    id: readInteger(row, 'id'),
    company: readString(row, 'company'),
    ipoName: readNullableString(row, 'ipo_name'),
    applicationDate: readString(row, 'application_date'),
    accountId: readInteger(row, 'account_id'),
    accountName: readString(row, 'account_name'),
    appliedAmount: readInteger(row, 'applied_amount_paise'),
    mandateReference: readNullableString(row, 'mandate_reference'),
    status,
    allottedUnits: readNullableInteger(row, 'allotted_units'),
    allotmentPricePaise: readNullableInteger(row, 'allotment_price_paise'),
    allotmentDate: readNullableString(row, 'allotment_date'),
    listingPricePaise: readNullableInteger(row, 'listing_price_paise'),
    investmentId: readNullableInteger(row, 'investment_id'),
    notes: readNullableString(row, 'notes'),
  };
}

export class InvestmentRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insert(details: InvestmentDetails & { ledgerAccountId: number; now: string }): Promise<number> {
    const d = details;
    const result = await this.db.run(
      `INSERT INTO investments (type, name, institution, symbol, person_id, ledger_account_id, status, opened_on, metal, purity,
         weight_mg, rate_per_gram_paise, making_charges_paise, gst_paise, interest_rate_bps, maturity_date, maturity_amount_paise,
         installment_paise, expected_repayment_date, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.type,
        d.name,
        d.institution,
        d.symbol,
        d.personId,
        d.ledgerAccountId,
        d.openedOn,
        d.metal,
        d.purity,
        d.weightMg,
        d.ratePerGramPaise,
        d.makingChargesPaise,
        d.gstPaise,
        d.interestRateBps,
        d.maturityDate,
        d.maturityAmountPaise,
        d.installmentPaise,
        d.expectedRepaymentDate,
        d.notes,
        d.now,
        d.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The investment was not saved.');
    return result.lastInsertId;
  }

  /** Edits descriptive details. Amounts that are money live in the ledger and are never edited here. */
  async updateDetails(
    id: number,
    d: Pick<
      InvestmentRecord,
      | 'name'
      | 'institution'
      | 'symbol'
      | 'interestRateBps'
      | 'maturityDate'
      | 'maturityAmountPaise'
      | 'installmentPaise'
      | 'expectedRepaymentDate'
      | 'notes'
    > & { now: string },
  ): Promise<void> {
    await this.db.run(
      `UPDATE investments SET name = ?, institution = ?, symbol = ?, interest_rate_bps = ?, maturity_date = ?, maturity_amount_paise = ?,
         installment_paise = ?, expected_repayment_date = ?, notes = ?, updated_at = ? WHERE id = ?`,
      [
        d.name,
        d.institution,
        d.symbol,
        d.interestRateBps,
        d.maturityDate,
        d.maturityAmountPaise,
        d.installmentPaise,
        d.expectedRepaymentDate,
        d.notes,
        d.now,
        id,
      ],
    );
  }

  async setStatus(
    id: number,
    status: 'active' | 'closed',
    closedOn: string | null,
    now: string,
  ): Promise<void> {
    await this.db.run('UPDATE investments SET status = ?, closed_on = ?, updated_at = ? WHERE id = ?', [
      status,
      closedOn,
      now,
      id,
    ]);
  }

  async get(id: number): Promise<InvestmentRecord | null> {
    const [row] = await this.db.query(
      `SELECT ${INV_COLUMNS} FROM investments i LEFT JOIN people p ON p.id = i.person_id WHERE i.id = ?`,
      [id],
    );
    return row ? toInvestment(row) : null;
  }

  async list(): Promise<InvestmentRecord[]> {
    return (
      await this.db.query(
        `SELECT ${INV_COLUMNS} FROM investments i LEFT JOIN people p ON p.id = i.person_id ORDER BY i.status, i.type, lower(i.name)`,
      )
    ).map(toInvestment);
  }

  /** Totals from the investment's active events. */
  async eventTotals(
    id: number,
    asOf?: string,
  ): Promise<{ unitsMilli: number; realized: number; income: number; invested: number; charges: number }> {
    const [row] = await this.db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN investment_action IN ('buy', 'opening', 'salary_contribution') THEN COALESCE(units_milli, 0)
                           WHEN investment_action = 'sell' THEN -COALESCE(units_milli, 0) ELSE 0 END), 0) AS units,
         COALESCE(SUM(CASE WHEN investment_action = 'sell' THEN COALESCE(realized_gain_paise, 0) ELSE 0 END), 0) AS realized,
         COALESCE(SUM(CASE WHEN investment_action IN ('interest_paid', 'interest_credited', 'dividend') THEN amount_paise ELSE 0 END), 0) AS income,
         COALESCE(SUM(CASE WHEN investment_action IN ('buy', 'opening', 'salary_contribution') THEN amount_paise ELSE 0 END), 0) AS invested,
         COALESCE(SUM(CASE WHEN investment_action = 'charge' THEN amount_paise ELSE 0 END), 0) AS charges
       FROM transactions WHERE investment_id = ? AND status = 'active' AND (? IS NULL OR transaction_date <= ?)`,
      [id, asOf ?? null, asOf ?? null],
    );
    if (!row) return { unitsMilli: 0, realized: 0, income: 0, invested: 0, charges: 0 };
    return {
      unitsMilli: readInteger(row, 'units'),
      realized: readInteger(row, 'realized'),
      income: readInteger(row, 'income'),
      invested: readInteger(row, 'invested'),
      charges: readInteger(row, 'charges'),
    };
  }

  // Valuations (stocks and mutual funds only)

  async upsertValuation(id: number, date: string, priceE4: number, now: string): Promise<void> {
    await this.db.run(
      `INSERT INTO investment_valuations (investment_id, valued_on, price_e4, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (investment_id, valued_on) DO UPDATE SET price_e4 = excluded.price_e4`,
      [id, date, priceE4, now],
    );
  }

  /** The date of the latest active event, or null. */
  async lastEventDate(id: number): Promise<string | null> {
    const [row] = await this.db.query(
      "SELECT MAX(transaction_date) AS d FROM transactions WHERE investment_id = ? AND status = 'active'",
      [id],
    );
    return row ? readNullableString(row, 'd') : null;
  }

  /** True when a sale or withdrawal (other than `exceptId`) is dated on or after `date`. */
  async hasOutflowOnOrAfter(id: number, date: string, exceptId: number): Promise<boolean> {
    const [row] = await this.db.query(
      `SELECT COUNT(*) AS n FROM transactions WHERE investment_id = ? AND status = 'active' AND id <> ?
       AND investment_action IN ('sell', 'withdraw') AND transaction_date >= ?`,
      [id, exceptId, date],
    );
    return row ? readInteger(row, 'n') > 0 : false;
  }

  /** The latest price entered on or before `asOf` (or ever, without it). */
  async latestValuation(id: number, asOf?: string): Promise<{ date: string; priceE4: number } | null> {
    const [row] = await this.db.query(
      `SELECT valued_on, price_e4 FROM investment_valuations
       WHERE investment_id = ? AND (? IS NULL OR valued_on <= ?) ORDER BY valued_on DESC LIMIT 1`,
      [id, asOf ?? null, asOf ?? null],
    );
    return row ? { date: readString(row, 'valued_on'), priceE4: readInteger(row, 'price_e4') } : null;
  }

  async valuations(id: number): Promise<{ date: string; priceE4: number }[]> {
    const rows = await this.db.query(
      'SELECT valued_on, price_e4 FROM investment_valuations WHERE investment_id = ? ORDER BY valued_on DESC',
      [id],
    );
    return rows.map((r) => ({ date: readString(r, 'valued_on'), priceE4: readInteger(r, 'price_e4') }));
  }

  // Attachments

  async linkAttachment(id: number, attachmentId: string, now: string): Promise<void> {
    await this.db.run(
      'INSERT INTO investment_attachments (investment_id, attachment_id, created_at) VALUES (?, ?, ?)',
      [id, attachmentId, now],
    );
  }

  async attachmentIds(id: number): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT attachment_id FROM investment_attachments WHERE investment_id = ? ORDER BY created_at',
      [id],
    );
    return rows.map((r) => readString(r, 'attachment_id'));
  }

  async unlinkAttachment(id: number, attachmentId: string): Promise<void> {
    await this.db.run('DELETE FROM investment_attachments WHERE investment_id = ? AND attachment_id = ?', [
      id,
      attachmentId,
    ]);
  }

  // IPO

  async insertIpo(
    d: Omit<
      IpoRecord,
      | 'id'
      | 'accountName'
      | 'allottedUnits'
      | 'allotmentPricePaise'
      | 'allotmentDate'
      | 'listingPricePaise'
      | 'investmentId'
    > & { now: string },
  ): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO ipo_applications (company, ipo_name, application_date, account_id, applied_amount_paise, mandate_reference, status,
         notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.company,
        d.ipoName,
        d.applicationDate,
        d.accountId,
        d.appliedAmount,
        d.mandateReference,
        d.status,
        d.notes,
        d.now,
        d.now,
      ],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The IPO application was not saved.');
    return result.lastInsertId;
  }

  async getIpo(id: number): Promise<IpoRecord | null> {
    const [row] = await this.db.query(
      `SELECT ${IPO_COLUMNS} FROM ipo_applications o JOIN accounts a ON a.id = o.account_id WHERE o.id = ?`,
      [id],
    );
    return row ? toIpo(row) : null;
  }

  async listIpos(): Promise<IpoRecord[]> {
    return (
      await this.db.query(
        `SELECT ${IPO_COLUMNS} FROM ipo_applications o JOIN accounts a ON a.id = o.account_id ORDER BY o.application_date DESC, o.id DESC`,
      )
    ).map(toIpo);
  }

  async updateIpo(
    id: number,
    d: Pick<
      IpoRecord,
      | 'status'
      | 'allottedUnits'
      | 'allotmentPricePaise'
      | 'allotmentDate'
      | 'listingPricePaise'
      | 'investmentId'
      | 'notes'
      | 'mandateReference'
    > & { now: string },
  ): Promise<void> {
    await this.db.run(
      `UPDATE ipo_applications SET status = ?, allotted_units = ?, allotment_price_paise = ?, allotment_date = ?, listing_price_paise = ?,
         investment_id = ?, notes = ?, mandate_reference = ?, updated_at = ? WHERE id = ?`,
      [
        d.status,
        d.allottedUnits,
        d.allotmentPricePaise,
        d.allotmentDate,
        d.listingPricePaise,
        d.investmentId,
        d.notes,
        d.mandateReference,
        d.now,
        id,
      ],
    );
  }

  async linkIpoAttachment(id: number, attachmentId: string, now: string): Promise<void> {
    await this.db.run('INSERT INTO ipo_attachments (ipo_id, attachment_id, created_at) VALUES (?, ?, ?)', [
      id,
      attachmentId,
      now,
    ]);
  }

  async ipoAttachmentIds(id: number): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT attachment_id FROM ipo_attachments WHERE ipo_id = ? ORDER BY created_at',
      [id],
    );
    return rows.map((r) => readString(r, 'attachment_id'));
  }
}
