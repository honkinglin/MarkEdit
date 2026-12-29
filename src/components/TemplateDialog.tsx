import { messages } from '../i18n';
import type { Locale } from '../i18n';
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MarkdownPreview } from './MarkdownPreview';
import { fillTemplate, isoDate, ownTemplates, templates } from '../lib/templates';
import type { DocumentInput, DocumentRecord } from '../lib/documents';

/** Picks a starting template for a new document, with a preview. */
export function TemplateDialog({
  open,
  locale,
  documents,
  resolveImage,
  onCreate,
  onClose,
}: {
  open: boolean;
  locale: Locale;
  documents: readonly DocumentRecord[];
  resolveImage: (src: string) => string | undefined | Promise<string | undefined>;
  onCreate: (input: DocumentInput) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const own = useMemo(
    () => (open ? ownTemplates(documents, locale) : []),
    [open, documents, locale],
  );
  const builtIn = templates(locale);
  const [selected, setSelected] = useState('');
  // The time is fixed when the dialog opens, so the preview matches what is created.
  const now = useMemo(() => new Date(), [open]);
  const date = isoDate(now);
  /** The new document's name, once typed over. */
  const [typed, setTyped] = useState<string | null>(null);
  const mine = own.find((item) => item.id === selected);
  const supplied = builtIn.find((item) => item.id === selected);
  // At first, or when the chosen one is gone: the first in the list.
  const chosenOwn = mine ?? (supplied ? undefined : own[0]);
  const template = chosenOwn ?? supplied ?? builtIn[0];
  const suggested = chosenOwn
    ? fillTemplate(chosenOwn.title, now)
    : (supplied ?? builtIn[0]).name(date);
  const title = (typed ?? suggested).trim() || suggested;
  const content = chosenOwn
    ? fillTemplate(chosenOwn.content, now, title)
    : (supplied ?? builtIn[0]).content(date);
  const preview = useDeferredValue(content);

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    setTyped(null);
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
  }, [open]);

  const choice = (id: string, name: string, description: string) => (
    <label key={id}>
      <input
        type="radio"
        name="template"
        checked={id === template.id}
        onChange={() => {
          setSelected(id);
          setTyped(null);
        }}
        aria-describedby={`${titleId}-${id}`}
      />
      <span>
        <strong>{name}</strong>
        <small id={`${titleId}-${id}`}>{description}</small>
      </span>
    </label>
  );

  return (
    <dialog
      ref={dialog}
      className="command-dialog template-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{messages.newFromTemplate}</h2>
        <button aria-label={messages.close} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onCreate({ name: title, content, tags: chosenOwn?.tags });
        }}
      >
        <div className="template-layout">
          <fieldset className="template-choices">
            <legend className="sr-only">{messages.templates}</legend>
            {own.length > 0 && <p className="template-group">{messages.yourTemplates}</p>}
            {own.map((item) => choice(item.id, item.title, item.group || messages.ownTemplate))}
            {own.length > 0 && <p className="template-group">{messages.builtInTemplates}</p>}
            {builtIn.map((item) => choice(item.id, item.title, item.description))}
          </fieldset>
          <section
            className="template-preview"
            aria-label={messages.templatePreview(template.title)}
            tabIndex={0}
          >
            {open && (
              <MarkdownPreview value={preview} locale={locale} resolveImage={resolveImage} />
            )}
          </section>
        </div>
        <label className="folder-name">
          <span>{messages.documentName}</span>
          <input
            value={typed ?? suggested}
            maxLength={120}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <p className="template-hint">{messages.templateHint}</p>
        <div className="storage-actions">
          <button type="button" className="text-button" onClick={onClose}>
            {messages.cancel}
          </button>
          <button type="submit" className="export-button">
            {messages.useTemplate}
          </button>
        </div>
      </form>
    </dialog>
  );
}
