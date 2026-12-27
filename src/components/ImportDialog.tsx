import { messages } from '../i18n';
import type { Locale } from '../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { FileArchive, FolderOpen, X } from 'lucide-react';
import { ImportError, planImport, prepareImport } from '../lib/importNotes';
import type { ImportPlan, ImportSource } from '../lib/importNotes';
import type { DocumentInput } from '../lib/documents';

type Step =
  | { kind: 'choose'; error?: string }
  | { kind: 'reading' }
  | { kind: 'ready'; plan: ImportPlan }
  | { kind: 'importing'; done: number; total: number };

const SHOWN = 3;

/** Imports a folder or .zip of notes: choose, look over what was found, then import. */
export function ImportDialog({
  open,
  source,
  locale,
  existing,
  storeImage,
  onImport,
  onClose,
}: {
  open: boolean;
  /** Dropped onto the page; read as soon as the dialog opens. */
  source: ImportSource | null;
  locale: Locale;
  /** Names of the documents already in the library. */
  existing: () => string[];
  storeImage: (image: Blob) => Promise<string>;
  /** Creates the documents; resolves to whether that worked. */
  onImport: (documents: DocumentInput[], failedImages: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const archiveInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [folder, setFolder] = useState('');
  const running = useRef<AbortController | null>(null);

  async function read(chosen: ImportSource) {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    setStep({ kind: 'reading' });
    try {
      const plan = await planImport(chosen, {
        existing: existing(),
        chinese: locale === 'zh',
        signal,
      });
      if (signal.aborted) return;
      setFolder(plan.name);
      setStep({ kind: 'ready', plan });
    } catch (error) {
      if (signal.aborted) return;
      const reason = error instanceof ImportError ? error.reason : null;
      setStep({
        kind: 'choose',
        error:
          reason === 'empty'
            ? messages.importEmpty
            : reason === 'many'
              ? messages.importTooMany
              : reason === 'archive'
                ? messages.importBadArchive
                : messages.importUnreadable,
      });
    }
  }

  async function run(plan: ImportPlan) {
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    setStep({ kind: 'importing', done: 0, total: plan.images.length });
    try {
      const { documents, failedImages } = await prepareImport(plan, {
        folder,
        storeImage,
        signal,
        onProgress: (done, total) => setStep({ kind: 'importing', done, total }),
      });
      // Past this point the documents are written, so closing no longer cancels.
      running.current = null;
      if (await onImport(documents, failedImages)) onClose();
      else setStep({ kind: 'ready', plan });
    } catch {
      if (!signal.aborted) setStep({ kind: 'choose', error: messages.importUnreadable });
    }
  }

  const readSource = useRef(read);
  readSource.current = read;
  useEffect(() => {
    if (!open) {
      running.current?.abort();
      running.current = null;
      dialog.current?.close();
      return;
    }
    dialog.current?.showModal();
    if (source) void readSource.current(source);
    else setStep({ kind: 'choose' });
  }, [open, source]);

  // React has no prop for this attribute in every version of its types.
  useEffect(() => folderInput.current?.setAttribute('webkitdirectory', ''), []);

  const choose = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length) void read(files);
  };
  const plan = step.kind === 'ready' ? step.plan : null;
  const notes = plan && [
    ...(plan.missing ? [messages.importMissingImages(plan.missing)] : []),
    ...(plan.skipped.length
      ? [
          messages.importSkipped(
            plan.skipped.length,
            plan.skipped.slice(0, SHOWN).join(', ') + (plan.skipped.length > SHOWN ? '…' : ''),
          ),
        ]
      : []),
    ...(plan.ignored ? [messages.importIgnored(plan.ignored)] : []),
  ];

  return (
    <dialog
      ref={dialog}
      className="command-dialog import-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{messages.importNotes}</h2>
        <button aria-label={messages.close} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <input
        ref={folderInput}
        type="file"
        data-import="folder"
        multiple
        hidden
        onChange={(event) => choose(event.target)}
      />
      <input
        ref={archiveInput}
        type="file"
        data-import="archive"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => choose(event.target)}
      />
      {step.kind === 'choose' && (
        <>
          <p className="storage-note">{messages.importIntro}</p>
          {step.error && (
            <p className="import-error" role="alert">
              {step.error}
            </p>
          )}
          <div className="import-choices">
            <button className="text-button" onClick={() => folderInput.current?.click()}>
              <FolderOpen size={18} />
              {messages.importChooseFolder}
            </button>
            <button className="text-button" onClick={() => archiveInput.current?.click()}>
              <FileArchive size={18} />
              {messages.importChooseArchive}
            </button>
          </div>
        </>
      )}
      {(step.kind === 'reading' || step.kind === 'importing') && (
        <p className="import-progress" role="status">
          {step.kind === 'reading'
            ? messages.importReading
            : step.total
              ? messages.importStoring(step.done + 1, step.total)
              : messages.importCreating}
        </p>
      )}
      {plan && notes && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(plan);
          }}
        >
          <p className="import-found" role="status">
            {messages.importFound(plan.notes.length, plan.folders, plan.images.length)}
          </p>
          {notes.length > 0 && (
            <ul className="import-notes">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          <label className="import-folder">
            {messages.importIntoFolder}
            <input
              value={folder}
              maxLength={200}
              placeholder={messages.importTopLevel}
              onChange={(event) => setFolder(event.target.value)}
            />
          </label>
          <p className="storage-note">{messages.importCopies}</p>
          <div className="storage-actions">
            <button type="button" className="text-button" onClick={onClose}>
              {messages.cancel}
            </button>
            <button type="submit" className="export-button">
              {messages.importDocuments(plan.notes.length)}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
