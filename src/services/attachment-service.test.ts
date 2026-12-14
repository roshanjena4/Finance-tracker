import initSqlJs from 'sql.js';
import { toHex, utf8 } from '@/infrastructure/crypto/bytes';
import { createMemoryPlatform } from '@/infrastructure/platform/memory-platform';
import { AttachmentError, AttachmentService, MAX_ATTACHMENT_BYTES } from './attachment-service';
import { SecurityService } from './security-service';

async function setup() {
  const platform = createMemoryPlatform(await initSqlJs());
  const security = new SecurityService(platform, { pinIterations: 1000 });
  await security.setUp('482913');
  return { platform, attachments: new AttachmentService(security.database, platform.files) };
}

const RECEIPT = utf8('%PDF-1.7 receipt for Example Kitchen');

describe('AttachmentService', () => {
  it('stores files encrypted and reads them back', async () => {
    const { platform, attachments } = await setup();
    const record = await attachments.store(RECEIPT, 'application/pdf');
    const onDisk = await platform.files.read(record.storageName);
    expect(onDisk).not.toBeNull();
    expect(new TextDecoder().decode(onDisk ?? new Uint8Array())).not.toContain('receipt');
    expect(record.storageName).not.toContain(record.id);
    const { data } = await attachments.read(record.id);
    expect(toHex(data)).toBe(toHex(RECEIPT));
  });

  it('detects a tampered file', async () => {
    const { platform, attachments } = await setup();
    const record = await attachments.store(RECEIPT, 'application/pdf');
    const sealed = (await platform.files.read(record.storageName)) ?? new Uint8Array();
    sealed[20] = (sealed[20] ?? 0) ^ 1;
    await platform.files.write(record.storageName, sealed);
    await expect(attachments.read(record.id)).rejects.toMatchObject({ reason: 'corrupt' });
  });

  it('cannot open one attachment’s file as another', async () => {
    const { platform, attachments } = await setup();
    const a = await attachments.store(RECEIPT, 'application/pdf');
    const b = await attachments.store(utf8('another bill'), 'application/pdf');
    await platform.files.write(b.storageName, (await platform.files.read(a.storageName)) ?? new Uint8Array());
    await expect(attachments.read(b.id)).rejects.toMatchObject({ reason: 'corrupt' });
  });

  it('enforces type and size limits', async () => {
    const { attachments } = await setup();
    await expect(attachments.store(RECEIPT, 'text/html')).rejects.toBeInstanceOf(AttachmentError);
    await expect(
      attachments.store(new Uint8Array(MAX_ATTACHMENT_BYTES + 1), 'image/jpeg'),
    ).rejects.toMatchObject({
      reason: 'too-large',
    });
  });

  it('deletes both the record and the file', async () => {
    const { platform, attachments } = await setup();
    const record = await attachments.store(RECEIPT, 'image/png');
    await attachments.delete(record.id);
    expect(await platform.files.exists(record.storageName)).toBe(false);
    await expect(attachments.read(record.id)).rejects.toMatchObject({ reason: 'missing' });
  });
});
