import { messages } from '../i18n';
import { useEffect } from 'react';
import { CopyPlus, Eye, X } from 'lucide-react';
import { MarkdownPreview } from './MarkdownPreview';
import { resolveAsset } from '../lib/assets';
import type { SharedDocument } from '../lib/share';
import type { Locale } from '../i18n';

export type IncomingShare =
  { status: 'loading' } | { status: 'ready'; document: SharedDocument } | { status: 'error' };

/** Read-only view of a document opened from a share link. */
export function SharedView({
  share,
  locale,
  busy,
  onSave,
  onClose,
}: {
  share: IncomingShare;
  locale: Locale;
  busy: boolean;
  onSave: (document: SharedDocument) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  const name = share.status === 'ready' ? share.document.name || messages.untitledMd : '';
  return (
    <section className="shared-view" aria-label={messages.sharedDocument}>
      <header className="topbar shared-topbar">
        <div className="topbar-start">
          <span className="shared-badge">
            <Eye size={14} />
            {messages.readOnly}
          </span>
          <strong className="shared-title">{name}</strong>
        </div>
        <div className="topbar-end">
          {share.status === 'ready' && (
            <button
              className="export-button"
              disabled={busy}
              onClick={() => onSave(share.document)}
            >
              <CopyPlus size={15} />
              {messages.saveACopyToMyDocuments}
            </button>
          )}
          <button
            className="icon-button"
            aria-label={messages.closeSharedDocument}
            title={messages.closeSharedDocument}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
      </header>
      <div className="shared-body">
        {share.status === 'ready' ? (
          <MarkdownPreview
            value={share.document.content}
            locale={locale}
            resolveImage={resolveAsset}
          />
        ) : (
          <div className="empty-workspace" role={share.status === 'error' ? 'alert' : 'status'}>
            <h1>
              {share.status === 'error' ? messages.shareLinkBroken : messages.openingSharedDocument}
            </h1>
            {share.status === 'error' && <p>{messages.shareLinkBrokenHint}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
