import { messages } from '../i18n';
import type { Locale } from '../i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MarkdownPreview } from './MarkdownPreview';
import { isoDate, templates } from '../lib/templates';

/** Picks a starting template for a new document, with a preview. */
export function TemplateDialog({
  open,
  locale,
  onCreate,
  onClose,
}: {
  open: boolean;
  locale: Locale;
  onCreate: (name: string, content: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const list = templates(locale);
  const [selected, setSelected] = useState(list[0].id);
  // The date is fixed when the dialog opens, so the preview matches what is created.
  const date = useMemo(() => isoDate(), [open]);
  const template = list.find((item) => item.id === selected) ?? list[0];

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
  }, [open]);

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
          onCreate(`${template.name(date)}.md`, template.content(date));
        }}
      >
        <div className="template-layout">
          <fieldset className="template-choices">
            <legend className="sr-only">{messages.templates}</legend>
            {list.map((item) => (
              <label key={item.id}>
                <input
                  type="radio"
                  name="template"
                  checked={item.id === template.id}
                  onChange={() => setSelected(item.id)}
                  aria-describedby={`${titleId}-${item.id}`}
                />
                <span>
                  <strong>{item.title}</strong>
                  <small id={`${titleId}-${item.id}`}>{item.description}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <section
            className="template-preview"
            aria-label={messages.templatePreview(template.title)}
            tabIndex={0}
          >
            {open && <MarkdownPreview value={template.content(date)} locale={locale} />}
          </section>
        </div>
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
