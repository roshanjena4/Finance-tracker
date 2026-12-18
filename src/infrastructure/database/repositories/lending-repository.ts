import type { InterestMethod, RatePeriod } from '@/domain/lending/interest';
import { DatabaseError, type SqlExecutor } from '../driver';
import { readInteger, readNullableInteger, readNullableString, readString } from '../rows';

export type DocumentLabel = 'collateral' | 'security_deposit' | 'agreement' | 'id_proof' | 'other';
export const DOCUMENT_LABELS: readonly DocumentLabel[] = [
  'collateral',
  'security_deposit',
  'agreement',
  'id_proof',
  'other',
];

export interface BorrowerDetails {
  phone: string | null;
  address: string | null;
  relationship: string | null;
  description: string | null;
  notes: string | null;
}

export interface BorrowerRecord extends BorrowerDetails {
  id: number;
  name: string;
}

export interface StoredTerms {
  /** Null for a loan restored from a backup made before migration 9. */
  method: InterestMethod | null;
  period: RatePeriod;
  agreedAmount: number | null;
}

export interface WitnessFields {
  name: string;
  phone: string | null;
  address: string | null;
}

export interface WitnessRecord extends WitnessFields {
  id: number;
  investmentId: number;
}

const METHODS: readonly InterestMethod[] = ['none', 'fixed', 'simple', 'compound'];

/** Borrower details, loan terms, witnesses and labelled documents for loans you gave (migration 9). */
export class LendingRepository {
  constructor(private readonly db: SqlExecutor) {}

  // Borrowers (people)

  async borrower(personId: number): Promise<BorrowerRecord | null> {
    const [row] = await this.db.query(
      'SELECT id, name, phone, address, relationship, description, notes FROM people WHERE id = ?',
      [personId],
    );
    if (!row) return null;
    return {
      id: readInteger(row, 'id'),
      name: readString(row, 'name'),
      phone: readNullableString(row, 'phone'),
      address: readNullableString(row, 'address'),
      relationship: readNullableString(row, 'relationship'),
      description: readNullableString(row, 'description'),
      notes: readNullableString(row, 'notes'),
    };
  }

  async updateBorrower(personId: number, name: string, d: BorrowerDetails, now: string): Promise<void> {
    await this.db.run(
      `UPDATE people SET name = ?, phone = ?, address = ?, relationship = ?, description = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [name, d.phone, d.address, d.relationship, d.description, d.notes, now, personId],
    );
  }

  async linkPersonAttachment(
    personId: number,
    attachmentId: string,
    note: string | null,
    now: string,
  ): Promise<void> {
    await this.db.run(
      'INSERT INTO person_attachments (person_id, attachment_id, note, created_at) VALUES (?, ?, ?, ?)',
      [personId, attachmentId, note, now],
    );
  }

  async personAttachments(personId: number): Promise<{ attachmentId: string; note: string | null }[]> {
    const rows = await this.db.query(
      'SELECT attachment_id, note FROM person_attachments WHERE person_id = ? ORDER BY created_at',
      [personId],
    );
    return rows.map((r) => ({
      attachmentId: readString(r, 'attachment_id'),
      note: readNullableString(r, 'note'),
    }));
  }

  async unlinkPersonAttachment(personId: number, attachmentId: string): Promise<void> {
    await this.db.run('DELETE FROM person_attachments WHERE person_id = ? AND attachment_id = ?', [
      personId,
      attachmentId,
    ]);
  }

  // Terms (on the investment row)

  async terms(investmentId: number): Promise<StoredTerms | null> {
    const [row] = await this.db.query(
      'SELECT interest_method, interest_rate_period, agreed_amount FROM investments WHERE id = ?',
      [investmentId],
    );
    if (!row) return null;
    const method = METHODS.find((m) => m === readNullableString(row, 'interest_method')) ?? null;
    const period = readNullableString(row, 'interest_rate_period') === 'month' ? 'month' : 'year';
    return { method, period, agreedAmount: readNullableInteger(row, 'agreed_amount') };
  }

  async setTerms(
    investmentId: number,
    terms: StoredTerms & { method: InterestMethod },
    now: string,
  ): Promise<void> {
    await this.db.run(
      `UPDATE investments SET interest_method = ?, interest_rate_period = ?, agreed_amount = ?, updated_at = ?
       WHERE id = ?`,
      [terms.method, terms.period, terms.agreedAmount, now, investmentId],
    );
  }

  // Witnesses

  async witnesses(investmentId: number): Promise<WitnessRecord[]> {
    const rows = await this.db.query(
      'SELECT id, investment_id, name, phone, address FROM loan_witnesses WHERE investment_id = ? ORDER BY id',
      [investmentId],
    );
    return rows.map((r) => ({
      id: readInteger(r, 'id'),
      investmentId: readInteger(r, 'investment_id'),
      name: readString(r, 'name'),
      phone: readNullableString(r, 'phone'),
      address: readNullableString(r, 'address'),
    }));
  }

  async witness(id: number): Promise<WitnessRecord | null> {
    const [row] = await this.db.query(
      'SELECT id, investment_id, name, phone, address FROM loan_witnesses WHERE id = ?',
      [id],
    );
    return row
      ? {
          id: readInteger(row, 'id'),
          investmentId: readInteger(row, 'investment_id'),
          name: readString(row, 'name'),
          phone: readNullableString(row, 'phone'),
          address: readNullableString(row, 'address'),
        }
      : null;
  }

  async insertWitness(investmentId: number, w: WitnessFields, now: string): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO loan_witnesses (investment_id, name, phone, address, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [investmentId, w.name, w.phone, w.address, now, now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The witness was not saved.');
    return result.lastInsertId;
  }

  async updateWitness(id: number, w: WitnessFields, now: string): Promise<void> {
    await this.db.run(
      'UPDATE loan_witnesses SET name = ?, phone = ?, address = ?, updated_at = ? WHERE id = ?',
      [w.name, w.phone, w.address, now, id],
    );
  }

  async deleteWitness(id: number): Promise<void> {
    await this.db.run('DELETE FROM witness_attachments WHERE witness_id = ?', [id]);
    await this.db.run('DELETE FROM loan_witnesses WHERE id = ?', [id]);
  }

  async linkWitnessAttachment(witnessId: number, attachmentId: string, now: string): Promise<void> {
    await this.db.run(
      'INSERT INTO witness_attachments (witness_id, attachment_id, created_at) VALUES (?, ?, ?)',
      [witnessId, attachmentId, now],
    );
  }

  async witnessAttachmentIds(witnessId: number): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT attachment_id FROM witness_attachments WHERE witness_id = ? ORDER BY created_at',
      [witnessId],
    );
    return rows.map((r) => readString(r, 'attachment_id'));
  }

  async unlinkWitnessAttachment(witnessId: number, attachmentId: string): Promise<void> {
    await this.db.run('DELETE FROM witness_attachments WHERE witness_id = ? AND attachment_id = ?', [
      witnessId,
      attachmentId,
    ]);
  }

  // Labelled loan documents (investment_attachments)

  async labelLoanAttachment(
    investmentId: number,
    attachmentId: string,
    label: DocumentLabel,
    note: string | null,
  ): Promise<void> {
    await this.db.run(
      'UPDATE investment_attachments SET label = ?, note = ? WHERE investment_id = ? AND attachment_id = ?',
      [label, note, investmentId, attachmentId],
    );
  }

  async loanAttachmentLabels(
    investmentId: number,
  ): Promise<{ attachmentId: string; label: DocumentLabel; note: string | null }[]> {
    const rows = await this.db.query(
      'SELECT attachment_id, label, note FROM investment_attachments WHERE investment_id = ? ORDER BY created_at',
      [investmentId],
    );
    return rows.map((r) => ({
      attachmentId: readString(r, 'attachment_id'),
      label: DOCUMENT_LABELS.find((l) => l === readNullableString(r, 'label')) ?? 'other',
      note: readNullableString(r, 'note'),
    }));
  }
}
