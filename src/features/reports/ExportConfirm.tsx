import { useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { ConfirmDialog } from '@/components/common/Overlay';
import { useSnackbar } from '@/components/common/snackbar-context';

export interface PendingExport {
  /** What the file is, for the dialog: "the December 2026 report as a PDF". */
  what: string;
  name: string;
  mimeType: string;
  build: () => Promise<Uint8Array>;
}

/**
 * The explicit step every export goes through (MASTER_REQUIREMENTS §15): a warning that the file
 * is not encrypted, then the file is made on the phone and handed to the share sheet.
 */
export function ExportConfirm({ pending, onClose }: { pending: PendingExport | null; onClose: () => void }) {
  const { services } = useFinance();
  const showSnackbar = useSnackbar();
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmDialog
      open={pending !== null}
      title="Export an unencrypted file?"
      confirmLabel="Export"
      busy={busy}
      onCancel={onClose}
      onConfirm={() => {
        if (!pending) return;
        setBusy(true);
        void (async () => {
          try {
            const data = await pending.build();
            const shared = await services.exports.share(pending.name, pending.mimeType, data);
            if (shared) showSnackbar({ text: `${pending.name} is ready` });
          } catch (error) {
            console.error('Export failed', error instanceof Error ? error.name : 'unknown');
            showSnackbar({ text: 'The export could not be made. Try again.' });
          } finally {
            setBusy(false);
            onClose();
          }
        })();
      }}
    >
      This makes {pending?.what ?? 'a file'}. Unlike your data in the app, the file is not encrypted: anyone
      who gets it can read your figures. You choose where it goes next.
    </ConfirmDialog>
  );
}
