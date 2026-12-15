import { describeSaveLocation } from './file-export';

describe('describeSaveLocation', () => {
  it('names the common Android save places in words', () => {
    expect(describeSaveLocation('com.android.providers.downloads.documents', 'msf:42')).toBe('Downloads');
    expect(describeSaveLocation('com.google.android.apps.docs.storage', 'doc=abc')).toBe('Google Drive');
    expect(
      describeSaveLocation(
        'com.android.externalstorage.documents',
        'primary:Documents/Backups/pfm.pfmbackup',
      ),
    ).toBe('Internal storage › Documents/Backups');
    expect(describeSaveLocation('com.android.externalstorage.documents', 'primary:pfm.pfmbackup')).toBe(
      'Internal storage',
    );
    expect(
      describeSaveLocation('com.android.externalstorage.documents', '1A2B-3C4D:Backups/pfm.pfmbackup'),
    ).toBe('SD card or USB drive › Backups');
  });

  it('does not guess about other providers', () => {
    expect(describeSaveLocation('com.example.cloud', 'x')).toBe('the place you chose');
    expect(describeSaveLocation(undefined, undefined)).toBe('the place you chose');
  });
});
