import { FileText, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { ATTACHMENT_MIME_TYPES } from '@/services/attachment-service';
import { DOCUMENT_LABELS, type AttachmentRecord, type DocumentLabel } from '@/services/lending-service';
import { formatDate } from '@/utils/dates';
import { DOCUMENT_LABEL_TEXT, readChosenFile } from './lending-format';

/** A dashed "Attach" target that opens the file chooser. */
export function AttachButton({ label, onFile }: { label: string; onFile: (file: File | undefined) => void }) {
  return (
    <label className="flex min-h-[var(--row-1)] cursor-pointer items-center justify-center gap-2 rounded-inner border-2 border-dashed border-field-edge px-4 text-sm font-semibold text-accent-text focus-within:outline-2 focus-within:outline-focus hover:bg-paper-3">
      <Plus className="size-4" aria-hidden="true" />
      {label}
      <input
        type="file"
        accept={ATTACHMENT_MIME_TYPES.join(',')}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          onFile(file);
        }}
      />
    </label>
  );
}

export interface DocumentEntry {
  attachment: AttachmentRecord;
  /** Shown first, e.g. "Collateral". */
  title: string;
  note?: string | null;
}

/** A list of stored photos and PDFs: tap to view, bin to remove (after a confirm). */
export function DocumentList({
  items,
  empty,
  onRemove,
}: {
  items: DocumentEntry[];
  empty?: ReactNode;
  onRemove: (attachmentId: string) => Promise<void>;
}) {
  const { services } = useFinance();
  const [viewing, setViewing] = useState<{ record: AttachmentRecord; url: string } | null>(null);
  const [removing, setRemoving] = useState<DocumentEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (viewing) URL.revokeObjectURL(viewing.url);
    },
    [viewing],
  );

  return (
    <>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {items.length === 0 ? (empty ?? null) : null}
      {items.length > 0 ? (
        <ul className="divide-y divide-rule">
          {items.map((d) => (
            <li key={d.attachment.id} className="flex min-h-[var(--row-1)] items-center gap-2">
              <button
                type="button"
                className="flex min-h-[var(--touch)] min-w-0 flex-1 items-center gap-3 rounded-inner text-left hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
                onClick={() => {
                  services.lending
                    .readDocument(d.attachment.id)
                    .then(({ data, record }) => {
                      setViewing({
                        record,
                        url: URL.createObjectURL(new Blob([data], { type: record.mimeType })),
                      });
                    })
                    .catch(() => {
                      setError('This file could not be opened. It may be damaged.');
                    });
                }}
              >
                <FileText className="size-5 shrink-0 text-muted" aria-hidden="true" />
                <span className="grid min-w-0">
                  <span className="truncate">{d.title}</span>
                  <span className="truncate text-sm text-muted">
                    {d.note ? `${d.note}, ` : ''}
                    {d.attachment.mimeType === 'application/pdf' ? 'PDF' : 'Photo'},{' '}
                    {formatDate(d.attachment.createdAt.slice(0, 10))}
                  </span>
                </span>
              </button>
              <IconButton
                label={`Remove ${d.title}`}
                onClick={() => {
                  setRemoving(d);
                }}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
      <BottomSheet
        open={viewing !== null}
        title={viewing ? 'Document' : ''}
        onClose={() => {
          setViewing(null);
        }}
      >
        {viewing ? (
          viewing.record.mimeType === 'application/pdf' ? (
            <p className="py-4 text-muted">
              This PDF is stored securely. PDF preview inside the app is not available yet.
            </p>
          ) : (
            <img src={viewing.url} alt="Document" className="mx-auto max-h-[70dvh] w-auto rounded-inner" />
          )
        ) : null}
      </BottomSheet>
      <ConfirmDialog
        open={removing !== null}
        title="Remove this file?"
        confirmLabel="Remove file"
        destructive
        onCancel={() => {
          setRemoving(null);
        }}
        onConfirm={() => {
          if (!removing) return;
          onRemove(removing.attachment.id)
            .catch(() => {
              setError('The file could not be removed. Try again.');
            })
            .finally(() => {
              setRemoving(null);
            });
        }}
      >
        The file is deleted from this phone. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}

/** Adds a labelled document to a loan: what it is, an optional note, then the file. */
export function LoanDocumentSheet({
  open,
  loanId,
  onClose,
  onSaved,
}: {
  open: boolean;
  loanId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { services } = useFinance();
  const [label, setLabel] = useState<DocumentLabel>('collateral');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet open={open} title="Add a document" onClose={onClose}>
      <div className="grid gap-1">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <PickerField
          label="What is it?"
          required
          options={DOCUMENT_LABELS.map((l) => ({ value: l, label: DOCUMENT_LABEL_TEXT[l] }))}
          value={label}
          onChange={setLabel}
        />
        <TextField
          label="Note"
          value={note}
          maxLength={200}
          placeholder="For example: gold chain, 10 g"
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        {busy ? (
          <Button loading loadingLabel="Saving">
            Saving
          </Button>
        ) : (
          <AttachButton
            label="Choose a photo or PDF"
            onFile={(file) => {
              setError(null);
              void readChosenFile(file).then(async (read) => {
                if (!read) return;
                if ('error' in read) {
                  setError(read.error);
                  return;
                }
                setBusy(true);
                try {
                  await services.lending.attachLoanDocument(loanId, read.data, read.type, label, note);
                  setNote('');
                  onSaved();
                } catch {
                  setError('It could not be attached. Try again.');
                } finally {
                  setBusy(false);
                }
              });
            }}
          />
        )}
      </div>
    </BottomSheet>
  );
}
