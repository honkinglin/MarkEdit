import { messages } from '../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface HeadingRename {
  index: number;
  line: number;
  /** The heading's Markdown, without its #s. */
  text: string;
  links: number;
  documents: number;
  /** Whether focus goes back to the outline afterwards. */
  fromOutline: boolean;
}

export function RenameHeadingDialog({
  request,
  onRename,
  onClose,
}: {
  /** The dialog is open while this is set. */
  request: HeadingRename | null;
  /** Resolves to false when the text cannot be a heading there. */
  onRename: (request: HeadingRename, text: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [rejected, setRejected] = useState(false);
  const titleId = useId();
  const hintId = useId();

  useEffect(() => {
    if (!request) {
      dialog.current?.close();
      return;
    }
    setText(request.text);
    setRejected(false);
    dialog.current?.showModal();
    input.current?.select();
  }, [request]);

  const valid = !!request && !!text.trim() && text.trim() !== request.text;
  return (
    <dialog
      ref={dialog}
      className="command-dialog folder-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {request && (
        <>
          <div className="dialog-heading">
            <h2 id={titleId}>{messages.renameHeadingTitle}</h2>
            <button aria-label={messages.close} onClick={onClose}>
              <X size={18} />
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (valid) void onRename(request, text).then((ok) => setRejected(!ok));
            }}
          >
            <label className="folder-name">
              <span>{messages.headingText}</span>
              <input
                ref={input}
                value={text}
                aria-describedby={hintId}
                aria-invalid={rejected || undefined}
                onChange={(event) => {
                  setText(event.target.value);
                  setRejected(false);
                }}
              />
            </label>
            <p id={hintId} className="storage-hint" role="status">
              {rejected
                ? messages.headingRejected
                : messages.headingLinks(request.links, request.documents)}
            </p>
            <div className="storage-actions">
              <button type="button" className="text-button" onClick={onClose}>
                {messages.cancel}
              </button>
              <button type="submit" className="export-button" disabled={!valid}>
                {messages.rename}
              </button>
            </div>
          </form>
        </>
      )}
    </dialog>
  );
}
