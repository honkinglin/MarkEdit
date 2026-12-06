import { messages } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, DatabaseBackup, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { assetCount } from '../lib/assets';
import { formatBytes, requestPersistence, storageStatus } from '../lib/storage';
import type { StorageStatus } from '../lib/storage';

export function StorageDialog({
  open,
  documentCount,
  lastBackupAt,
  locale,
  busy,
  onBackup,
  onRestore,
  onClose,
}: {
  open: boolean;
  documentCount: number;
  lastBackupAt: number | null;
  locale: string;
  busy: boolean;
  onBackup: () => void;
  onRestore: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [images, setImages] = useState<number | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    setDenied(false);
    let current = true;
    void storageStatus().then((next) => current && setStatus(next));
    void assetCount()
      .then((count) => current && setImages(count))
      .catch(() => current && setImages(null));
    return () => {
      current = false;
    };
  }, [open]);

  async function protect() {
    const granted = await requestPersistence();
    setDenied(!granted);
    setStatus(await storageStatus());
  }

  const persisted = status?.persisted;
  return (
    <dialog
      ref={dialog}
      className="command-dialog storage-dialog"
      aria-labelledby="storage-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="storage-title">{messages.storageAndBackup}</h2>
        <button aria-label={messages.closeStorageDialog} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <p className="storage-note">{messages.storageNote}</p>

      <section className={`storage-status${persisted ? ' is-protected' : ''}`}>
        {persisted ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
        <div>
          <p>
            {persisted === null || status === null
              ? messages.storageUnknown
              : persisted
                ? messages.storageProtected
                : messages.storageNotProtected}
          </p>
          {denied && <p className="storage-hint">{messages.storageDenied}</p>}
          {persisted === false && (
            <button className="text-button" onClick={() => void protect()}>
              {messages.protectStorage}
            </button>
          )}
        </div>
      </section>

      <ul className="storage-facts">
        <li>{messages.storageCounts(documentCount, images ?? 0)}</li>
        {status?.usage != null && status.quota != null && (
          <li>
            {messages.storageUsage(
              formatBytes(status.usage, locale),
              formatBytes(status.quota, locale),
            )}
          </li>
        )}
        <li>
          {lastBackupAt
            ? messages.lastBackup(
                new Date(lastBackupAt).toLocaleString(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              )
            : messages.neverBackedUp}
        </li>
      </ul>

      <div className="storage-actions">
        <button className="text-button" disabled={busy} onClick={onRestore}>
          <ArchiveRestore size={15} />
          {messages.importWorkspaceBackup}
        </button>
        <button className="export-button" disabled={busy} onClick={onBackup}>
          <DatabaseBackup size={15} />
          {messages.backUpNow}
        </button>
      </div>
    </dialog>
  );
}
