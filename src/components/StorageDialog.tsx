import { messages } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  Cloud,
  CloudOff,
  DatabaseBackup,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { assetCount } from '../lib/assets';
import { formatBytes, requestPersistence, storageStatus } from '../lib/storage';
import type { StorageStatus } from '../lib/storage';
import type { SyncState } from '../hooks/useSync';

export interface SyncControls {
  state: SyncState;
  onConnect: () => void;
  onSyncNow: () => void;
  onDisconnect: () => void;
}

function SyncSection({ sync, locale }: { sync: SyncControls; locale: string }) {
  const { status, email, lastSyncedAt, missing } = sync.state;
  const connected = status !== 'off' && status !== 'connecting';
  const time = (value: number) =>
    new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const detail =
    status === 'syncing'
      ? messages.syncSyncing
      : status === 'offline'
        ? messages.syncOffline
        : status === 'error'
          ? messages.syncError
          : status === 'reconnect'
            ? messages.syncReconnect
            : status === 'paused'
              ? messages.syncPaused(missing ?? 0)
              : lastSyncedAt
                ? messages.syncLast(time(lastSyncedAt))
                : messages.syncNever;
  const attention = status === 'reconnect' || status === 'paused' || status === 'error';
  return (
    <section
      className={`storage-status sync-status${attention ? '' : ' is-protected'}`}
      aria-labelledby="sync-title"
    >
      {connected && !attention ? <Cloud size={18} /> : <CloudOff size={18} />}
      <div>
        <h3 id="sync-title">{messages.syncTitle}</h3>
        {!connected ? (
          <>
            <p className="storage-hint">{messages.syncIntro}</p>
            <button
              className="text-button"
              disabled={status === 'connecting'}
              onClick={sync.onConnect}
            >
              {status === 'connecting' ? messages.connectingDropbox : messages.connectDropbox}
            </button>
          </>
        ) : (
          <>
            <p>{email ? messages.syncConnectedAs(email) : messages.syncConnected}</p>
            <p className="storage-hint" role="status">
              {detail}
            </p>
            <div className="sync-actions">
              {status === 'reconnect' ? (
                <button className="text-button" onClick={sync.onConnect}>
                  {messages.connectDropbox}
                </button>
              ) : (
                status !== 'paused' && (
                  <button
                    className="text-button"
                    disabled={status === 'syncing'}
                    onClick={sync.onSyncNow}
                  >
                    <RefreshCw size={13} />
                    {messages.syncNow}
                  </button>
                )
              )}
              <button className="text-button" onClick={sync.onDisconnect}>
                {messages.disconnectDropbox}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function StorageDialog({
  open,
  documentCount,
  lastBackupAt,
  locale,
  busy,
  onBackup,
  onRestore,
  onClose,
  shrinkImages,
  onShrinkImages,
  sync,
}: {
  open: boolean;
  documentCount: number;
  lastBackupAt: number | null;
  locale: string;
  busy: boolean;
  onBackup: () => void;
  onRestore: () => void;
  onClose: () => void;
  shrinkImages: boolean;
  onShrinkImages: (value: boolean) => void;
  /** Absent when this build has no Dropbox app key. */
  sync?: SyncControls;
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
      <p className="storage-note">
        {sync && sync.state.status !== 'off' && sync.state.status !== 'connecting'
          ? messages.storageNoteSynced
          : messages.storageNote}
      </p>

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

      {sync && <SyncSection sync={sync} locale={locale} />}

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

      <label className="storage-option">
        <input
          type="checkbox"
          checked={shrinkImages}
          onChange={(event) => onShrinkImages(event.target.checked)}
        />
        <span>
          {messages.shrinkImages}
          <small>{messages.shrinkImagesHint}</small>
        </span>
      </label>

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
