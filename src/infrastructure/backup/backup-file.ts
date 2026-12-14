import { importAesKey, open, seal } from '@/infrastructure/crypto/aead';
import {
  fromBase64,
  randomBytes,
  toBase64,
  toHex,
  utf8,
  wipe,
  type Bytes,
} from '@/infrastructure/crypto/bytes';
import { hkdfSha256, sha256 } from '@/infrastructure/crypto/kdf';
import { isKeyEscrow, type KeyEscrow } from '@/infrastructure/crypto/key-escrow';

/**
 * The backup file (MASTER_REQUIREMENTS §19), format 1:
 *
 *   PFM-BACKUP\n
 *   {header JSON}\n
 *   AES-256-GCM( gzip( payload JSON ) )
 *
 * The header is readable without a key and holds nothing financial: the format and schema
 * versions, when the backup was made, a random salt, and the key escrow (the database key sealed
 * under the recovery key, already encrypted). The body key is HKDF-SHA256(database key, salt).
 * The magic line and the header are the AEAD's associated data, so changing either breaks the
 * authentication tag. The payload also carries a SHA-256 of its contents, checked after opening.
 */
export const BACKUP_MAGIC = 'PFM-BACKUP';
export const BACKUP_FORMAT = 1;
export const BACKUP_EXTENSION = 'pfmbackup';
const INFO = utf8('pfm-backup/v1');

export interface BackupHeader {
  format: number;
  app: 'personal-finance-manager';
  createdAt: string;
  schemaVersion: number;
  salt: string;
  /** Null only if the phone had no escrow (then only this phone can open the backup). */
  escrow: KeyEscrow | null;
}

export type SqlCell = string | number | null | { b64: string };

export interface BackupTable {
  columns: string[];
  rows: SqlCell[][];
}

export interface BackupPayload {
  tables: Record<string, BackupTable>;
  /** Attachment contents, decrypted, keyed by attachment id. They are protected by the backup's own encryption. */
  files: Record<string, string>;
  summary: { transactions: number; accounts: number; attachments: number };
}

export class BackupFormatError extends Error {
  constructor(
    message: string,
    readonly reason: 'not-a-backup' | 'unsupported-format' | 'corrupt',
  ) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

async function bodyKey(databaseKey: Bytes, salt: Bytes): Promise<CryptoKey> {
  const raw = await hkdfSha256(databaseKey, salt, INFO);
  try {
    return await importAesKey(raw);
  } finally {
    wipe(raw);
  }
}

async function transform(data: Bytes, stream: CompressionStream | DecompressionStream): Promise<Bytes> {
  const body = new Response(data).body;
  if (!body) throw new BackupFormatError('The backup could not be processed.', 'corrupt');
  return new Uint8Array(await new Response(body.pipeThrough(stream)).arrayBuffer());
}

async function digest(payload: Omit<BackupPayload, 'digest'>): Promise<string> {
  return toHex(await sha256(utf8(JSON.stringify([payload.tables, payload.files, payload.summary]))));
}

export async function writeBackup(input: {
  databaseKey: Bytes;
  escrow: KeyEscrow | null;
  createdAt: string;
  schemaVersion: number;
  payload: BackupPayload;
}): Promise<Bytes> {
  const salt = randomBytes(32);
  const header: BackupHeader = {
    format: BACKUP_FORMAT,
    app: 'personal-finance-manager',
    createdAt: input.createdAt,
    schemaVersion: input.schemaVersion,
    salt: toBase64(salt),
    escrow: input.escrow,
  };
  const prefix = utf8(`${BACKUP_MAGIC}\n${JSON.stringify(header)}\n`);
  const json = utf8(JSON.stringify({ ...input.payload, digest: await digest(input.payload) }));
  const sealed = await seal(
    await bodyKey(input.databaseKey, salt),
    await transform(json, new CompressionStream('gzip')),
    prefix,
  );
  const out = new Uint8Array(prefix.length + sealed.length);
  out.set(prefix, 0);
  out.set(sealed, prefix.length);
  return out;
}

function isHeader(value: unknown): value is BackupHeader {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.format === 'number' &&
    v.app === 'personal-finance-manager' &&
    typeof v.createdAt === 'string' &&
    typeof v.schemaVersion === 'number' &&
    Number.isInteger(v.schemaVersion) &&
    typeof v.salt === 'string' &&
    (v.escrow === null || isKeyEscrow(v.escrow))
  );
}

/** Reads the header without any key. Throws BackupFormatError for anything that is not a backup we can read. */
export function readBackupHeader(file: Bytes): { header: BackupHeader; prefix: Bytes; sealed: Bytes } {
  const magic = utf8(`${BACKUP_MAGIC}\n`);
  if (file.length < magic.length || !magic.every((b, i) => file[i] === b))
    throw new BackupFormatError('This file is not a backup from this app.', 'not-a-backup');
  const end = file.indexOf(0x0a, magic.length);
  if (end < 0 || end - magic.length > 4096)
    throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.subarray(magic.length, end)));
  } catch {
    throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  }
  if (
    typeof header === 'object' &&
    header !== null &&
    (header as { format?: unknown }).format !== BACKUP_FORMAT
  )
    throw new BackupFormatError('This backup was made by a newer version of the app.', 'unsupported-format');
  if (!isHeader(header)) throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  return { header, prefix: file.slice(0, end + 1), sealed: file.slice(end + 1) };
}

/**
 * Opens a backup with a database key. Throws DecryptionError for the wrong key (or a tampered
 * file) and BackupFormatError if the contents are damaged.
 */
export async function openBackup(
  file: Bytes,
  databaseKey: Bytes,
): Promise<{ header: BackupHeader; payload: BackupPayload }> {
  const { header, prefix, sealed } = readBackupHeader(file);
  const compressed = await open(await bodyKey(databaseKey, fromBase64(header.salt)), sealed, prefix);
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        await transform(compressed, new DecompressionStream('gzip')),
      ),
    );
  } catch {
    throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  }
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (!isObject(parsed) || !isObject(parsed.tables) || !isObject(parsed.files) || !isObject(parsed.summary))
    throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  const p = parsed as unknown as BackupPayload & { digest?: unknown };
  const payload: BackupPayload = { tables: p.tables, files: p.files, summary: p.summary };
  if (p.digest !== (await digest(payload)))
    throw new BackupFormatError('The backup file is damaged.', 'corrupt');
  return { header, payload };
}
