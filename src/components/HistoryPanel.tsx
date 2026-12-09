import { messages } from '../i18n';
import { GitCompare, RotateCcw, Save } from 'lucide-react';
import type { DocumentRecord } from '../lib/documents';

export function HistoryPanel({
  document,
  busy,
  dateLocale,
  onCheckpoint,
  onRestore,
  onCompare,
}: {
  document: DocumentRecord;
  busy: boolean;
  dateLocale: string;
  onCheckpoint: () => void;
  onRestore: (snapshotId: string) => void;
  onCompare: (snapshotId: string) => void;
}) {
  return (
    <section className="history-panel" aria-label={messages.versionHistory}>
      <div className="panel-title">
        <span>{messages.versionHistory}</span>
      </div>
      <button className="snapshot-button" disabled={busy} onClick={onCheckpoint}>
        <Save size={15} />
        {messages.saveSnapshot}
      </button>
      <p className="empty-hint">{messages.snapshotPolicy}</p>
      <div className="version-list">
        {[...document.snapshots].reverse().map((snapshot) => (
          <div className="version-entry" key={snapshot.id}>
            <strong>{snapshot.name || messages.untitledMd}</strong>
            <time>{new Date(snapshot.createdAt).toLocaleString(dateLocale)}</time>
            <span>{messages.characterCount(snapshot.content.length)}</span>
            <div className="version-actions">
              <button onClick={() => onCompare(snapshot.id)}>
                <GitCompare size={13} />
                {messages.compareVersion}
              </button>
              <button disabled={busy} onClick={() => onRestore(snapshot.id)}>
                <RotateCcw size={13} />
                {messages.restoreThisVersion}
              </button>
            </div>
          </div>
        ))}
        {!document.snapshots.length && <p className="empty-hint">{messages.noVersionsYet}</p>}
      </div>
    </section>
  );
}
