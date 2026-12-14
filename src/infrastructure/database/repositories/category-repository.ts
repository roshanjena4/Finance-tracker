import type { CategoryColor, CategoryKind } from '@/domain/transactions/types';
import { CATEGORY_COLORS } from '@/domain/transactions/types';
import { DatabaseError, type SqlExecutor, type SqlRow } from '../driver';
import { readInteger, readNullableInteger, readString } from '../rows';

export interface CategoryRecord {
  id: number;
  parentId: number | null;
  kind: CategoryKind;
  name: string;
  icon: string;
  color: CategoryColor;
  sortOrder: number;
  isEnabled: boolean;
}

function toRecord(row: SqlRow): CategoryRecord {
  const kind = readString(row, 'kind');
  const color = readString(row, 'color');
  if (kind !== 'income' && kind !== 'expense') throw new DatabaseError('Unexpected category kind.');
  const match = CATEGORY_COLORS.find((c) => c === color);
  if (!match) throw new DatabaseError('Unexpected category colour.');
  return {
    id: readInteger(row, 'id'),
    parentId: readNullableInteger(row, 'parent_id'),
    kind,
    name: readString(row, 'name'),
    icon: readString(row, 'icon'),
    color: match,
    sortOrder: readInteger(row, 'sort_order'),
    isEnabled: readInteger(row, 'is_enabled') === 1,
  };
}

const COLUMNS = 'id, parent_id, kind, name, icon, color, sort_order, is_enabled';

export class CategoryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<CategoryRecord[]> {
    return (await this.db.query(`SELECT ${COLUMNS} FROM categories ORDER BY kind DESC, sort_order, id`)).map(
      toRecord,
    );
  }

  async get(id: number): Promise<CategoryRecord | null> {
    const [row] = await this.db.query(`SELECT ${COLUMNS} FROM categories WHERE id = ?`, [id]);
    return row ? toRecord(row) : null;
  }

  async insert(input: {
    parentId: number | null;
    kind: CategoryKind;
    name: string;
    icon: string;
    color: CategoryColor;
    now: string;
  }): Promise<number> {
    const result = await this.db.run(
      `INSERT INTO categories (parent_id, kind, name, icon, color, sort_order, is_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM categories WHERE parent_id IS ?), 1, ?, ?)`,
      [input.parentId, input.kind, input.name, input.icon, input.color, input.parentId, input.now, input.now],
    );
    if (result.lastInsertId === null) throw new DatabaseError('The category was not saved.');
    return result.lastInsertId;
  }

  async update(
    id: number,
    input: { name: string; icon: string; color: CategoryColor; now: string },
  ): Promise<void> {
    await this.db.run('UPDATE categories SET name = ?, icon = ?, color = ?, updated_at = ? WHERE id = ?', [
      input.name,
      input.icon,
      input.color,
      input.now,
      id,
    ]);
  }

  async setEnabled(id: number, enabled: boolean, now: string): Promise<void> {
    await this.db.run('UPDATE categories SET is_enabled = ?, updated_at = ? WHERE id = ? OR parent_id = ?', [
      enabled ? 1 : 0,
      now,
      id,
      id,
    ]);
  }

  async setSortOrder(id: number, sortOrder: number, now: string): Promise<void> {
    await this.db.run('UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ?', [
      sortOrder,
      now,
      id,
    ]);
  }

  async nameTaken(
    parentId: number | null,
    kind: CategoryKind,
    name: string,
    exceptId?: number,
  ): Promise<boolean> {
    const rows = await this.db.query(
      'SELECT id FROM categories WHERE COALESCE(parent_id, 0) = COALESCE(?, 0) AND kind = ? AND lower(trim(name)) = lower(trim(?)) AND id IS NOT ?',
      [parentId, kind, name, exceptId ?? null],
    );
    return rows.length > 0;
  }

  async usage(id: number): Promise<{ transactions: number; children: number }> {
    const [t] = await this.db.query('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', [id]);
    const [c] = await this.db.query('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?', [id]);
    return { transactions: t ? readInteger(t, 'n') : 0, children: c ? readInteger(c, 'n') : 0 };
  }

  async reassignTransactions(fromId: number, toId: number, now: string): Promise<number> {
    const result = await this.db.run(
      'UPDATE transactions SET category_id = ?, updated_at = ? WHERE category_id = ?',
      [toId, now, fromId],
    );
    return result.changes;
  }

  async delete(id: number): Promise<void> {
    await this.db.run('DELETE FROM categories WHERE id = ?', [id]);
  }
}
