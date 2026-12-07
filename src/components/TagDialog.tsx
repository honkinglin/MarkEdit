import { messages } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { normalizeTags, tagStates } from '../lib/library';
import type { Organized, TagState } from '../lib/library';

/**
 * Edits the tags of one or several documents. With several, a tag that only
 * some of them carry stays as it is unless it is switched on or off.
 */
export function TagDialog({
  documents,
  known,
  onApply,
  onClose,
}: {
  /** The documents being tagged; the dialog is open while this is not empty. */
  documents: Organized[];
  known: string[];
  onApply: (states: { tag: string; state: TagState }[]) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [states, setStates] = useState<{ tag: string; state: TagState }[]>([]);
  const [draft, setDraft] = useState('');
  const open = documents.length > 0;

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    setStates(tagStates(documents, known));
    setDraft('');
    dialog.current?.showModal();
    input.current?.focus();
    // Reset only when the dialog opens for a new selection.
  }, [open]);

  function add() {
    const [tag] = normalizeTags([draft]);
    setDraft('');
    if (!tag) return;
    setStates((current) => {
      const existing = current.find(
        (entry) => entry.tag.toLocaleLowerCase() === tag.toLocaleLowerCase(),
      );
      if (existing)
        return current.map((entry) => (entry === existing ? { ...entry, state: 'all' } : entry));
      return [...current, { tag, state: 'all' }];
    });
  }
  const toggle = (tag: string) =>
    setStates((current) =>
      current.map((entry) =>
        entry.tag === tag ? { ...entry, state: entry.state === 'all' ? 'none' : 'all' } : entry,
      ),
    );

  return (
    <dialog
      ref={dialog}
      className="command-dialog tag-dialog"
      aria-labelledby="tag-dialog-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="tag-dialog-title">
          {documents.length === 1
            ? messages.tagsFor(documents[0].name || messages.untitledMd)
            : messages.tagsForCount(documents.length)}
        </h2>
        <button aria-label={messages.closeTagDialog} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <form
        className="tag-add"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          ref={input}
          aria-label={messages.newTag}
          placeholder={messages.newTagPlaceholder}
          maxLength={40}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="text-button" disabled={!draft.trim()}>
          <Plus size={14} />
          {messages.addTag}
        </button>
      </form>
      {states.length > 0 ? (
        <ul className="tag-options">
          {states.map(({ tag, state }) => (
            <li key={tag}>
              <label>
                <input
                  type="checkbox"
                  checked={state === 'all'}
                  ref={(element) => {
                    if (element) element.indeterminate = state === 'some';
                  }}
                  onChange={() => toggle(tag)}
                />
                {tag}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-hint">{messages.noTagsYet}</p>
      )}
      <div className="storage-actions">
        <button className="text-button" onClick={onClose}>
          {messages.cancel}
        </button>
        <button
          className="export-button"
          onClick={() => {
            // A tag still typed in the box counts too.
            const [pending] = normalizeTags([draft]);
            onApply(
              pending &&
                !states.some(
                  (entry) => entry.tag.toLocaleLowerCase() === pending.toLocaleLowerCase(),
                )
                ? [...states, { tag: pending, state: 'all' }]
                : states,
            );
          }}
        >
          {messages.applyTags}
        </button>
      </div>
    </dialog>
  );
}
