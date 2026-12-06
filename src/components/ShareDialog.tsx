import { messages } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, Share2, X } from 'lucide-react';
import { MAX_SHARE_URL_LENGTH, shareUrl, supportsShareLinks } from '../lib/share';
import { assetPaths } from '../lib/assets';

type State =
  { status: 'working' } | { status: 'ready'; url: string } | { status: 'error'; message: string };

export function ShareDialog({
  open,
  name,
  content,
  onClose,
}: {
  open: boolean;
  name: string;
  content: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ status: 'working' });
  const [copied, setCopied] = useState(false);
  const hasLocalImages = assetPaths(content).length > 0;

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    setCopied(false);
    if (!supportsShareLinks()) {
      setState({ status: 'error', message: messages.shareUnsupported });
      return;
    }
    let active = true;
    setState({ status: 'working' });
    // The link is a snapshot of the document at the moment the dialog opens.
    void shareUrl({ name, content })
      .then((url) => {
        if (!active) return;
        setState(
          url.length > MAX_SHARE_URL_LENGTH
            ? { status: 'error', message: messages.shareTooLong }
            : { status: 'ready', url },
        );
      })
      .catch(() => active && setState({ status: 'error', message: messages.shareFailed }));
    return () => {
      active = false;
    };
    // Only regenerate when the dialog opens; edits made meanwhile belong to a new link.
  }, [open]);

  async function copy() {
    if (state.status !== 'ready') return;
    try {
      await navigator.clipboard.writeText(state.url);
    } catch {
      field.current?.select();
      if (!document.execCommand('copy')) return;
    }
    setCopied(true);
  }

  return (
    <dialog
      ref={dialog}
      className="command-dialog share-dialog"
      aria-labelledby="share-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="share-title">{messages.shareReadOnlyLink}</h2>
        <button aria-label={messages.closeShareDialog} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {state.status === 'error' ? (
        <p className="share-error" role="alert">
          {state.message}
        </p>
      ) : (
        <>
          <div className="share-link">
            <Link2 size={16} />
            <input
              ref={field}
              readOnly
              aria-label={messages.shareLink}
              value={state.status === 'ready' ? state.url : messages.creatingLink}
              onFocus={(event) => event.target.select()}
            />
          </div>
          <div className="dialog-actions">
            {typeof navigator.share === 'function' && (
              <button
                className="text-button"
                disabled={state.status !== 'ready'}
                onClick={() => {
                  if (state.status === 'ready')
                    void navigator.share({ title: name, url: state.url }).catch(() => undefined);
                }}
              >
                <Share2 size={15} />
                {messages.shareVia}
              </button>
            )}
            <button
              className="export-button"
              disabled={state.status !== 'ready'}
              onClick={() => void copy()}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? messages.linkCopied : messages.copyLink}
            </button>
          </div>
        </>
      )}
      <ul className="share-notes">
        <li>{messages.shareNoteSnapshot}</li>
        <li>{messages.shareNotePrivacy}</li>
        {hasLocalImages && <li className="share-warning">{messages.shareNoteImages}</li>}
      </ul>
    </dialog>
  );
}
