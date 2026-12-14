import { DatabaseError, type SqlRow } from './driver';

/** Typed readers for result rows: they check at runtime instead of asserting types. */
export function readString(row: SqlRow, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') throw new DatabaseError(`Column ${column} is not text.`);
  return value;
}

export function readNullableString(row: SqlRow, column: string): string | null {
  const value = row[column];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new DatabaseError(`Column ${column} is not text.`);
  return value;
}

export function readInteger(row: SqlRow, column: string): number {
  const value = row[column];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new DatabaseError(`Column ${column} is not an integer.`);
  }
  return value;
}

export function readNullableInteger(row: SqlRow, column: string): number | null {
  const value = row[column];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new DatabaseError(`Column ${column} is not an integer.`);
  }
  return value;
}
