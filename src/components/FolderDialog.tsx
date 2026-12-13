import { messages } from '../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { Folder, Home, X } from 'lucide-react';
import { folderName, normalizeFolder, parentFolder } from '../lib/folders';
import type { FolderNode } from '../lib/folders';

export type FolderRequest =
  | { kind: 'create'; parent: string }
  | { kind: 'rename'; path: string }
  | { kind: 'move'; ids: string[]; label: string; current: string | null };

/** Creates or renames a folder, or chooses where documents go. */
export function FolderDialog({
  request,
  folders,
  onCreate,
  onRename,
  onMove,
  onClose,
}: {
  /** The dialog is open while this is set. */
  request: FolderRequest | null;
  folders: FolderNode[];
  onCreate: (path: string) => void;
  onRename: (from: string, to: string) => void;
  onMove: (ids: string[], folder: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const titleId = useId();
  const open = request !== null;

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    setName(request.kind === 'rename' ? folderName(request.path) : '');
    setTarget(request.kind === 'move' ? (request.current ?? '') : '');
    dialog.current?.showModal();
    if (request.kind === 'move')
      dialog.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
    else input.current?.select();
    // Reset only when a new request opens the dialog.
  }, [request]);

  if (!request) return <dialog ref={dialog} className="command-dialog folder-dialog" />;

  // A new folder typed while moving is created inside the chosen one.
  const typed = normalizeFolder(request.kind === 'rename' ? name.replaceAll('/', '-') : name);
  const parent =
    request.kind === 'create'
      ? request.parent
      : request.kind === 'rename'
        ? parentFolder(request.path)
        : target;
  const destination = typed ? normalizeFolder(parent ? `${parent}/${typed}` : typed) : '';
  const valid =
    request.kind === 'move'
      ? request.current === null ||
        !!destination ||
        target.toLocaleLowerCase() !== request.current.toLocaleLowerCase()
      : !!destination && (request.kind !== 'rename' || destination !== request.path);

  function submit() {
    if (!request || !valid) return;
    if (request.kind === 'create') onCreate(destination);
    else if (request.kind === 'rename') onRename(request.path, destination);
    else onMove(request.ids, destination || target);
  }

  const title =
    request.kind === 'create'
      ? request.parent
        ? messages.newSubfolderIn(folderName(request.parent))
        : messages.newFolder
      : request.kind === 'rename'
        ? messages.renameFolderNamed(folderName(request.path))
        : messages.moveNamed(request.label);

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
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <button aria-label={messages.close} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {request.kind === 'move' && (
          <fieldset className="folder-choices">
            <legend>{messages.moveTo}</legend>
            <label>
              <input
                type="radio"
                name="folder"
                checked={target === ''}
                onChange={() => setTarget('')}
              />
              <Home size={14} />
              {messages.topLevel}
            </label>
            {folders.map((folder) => (
              <label key={folder.path} style={{ paddingLeft: 8 + folder.depth * 16 }}>
                <input
                  type="radio"
                  name="folder"
                  checked={target.toLocaleLowerCase() === folder.path.toLocaleLowerCase()}
                  onChange={() => setTarget(folder.path)}
                />
                <Folder size={14} />
                {folder.name}
              </label>
            ))}
          </fieldset>
        )}
        <label className="folder-name">
          <span>
            {request.kind === 'move'
              ? target
                ? messages.orNewFolderInside(folderName(target))
                : messages.orNewFolder
              : messages.folderName}
          </span>
          <input
            ref={input}
            value={name}
            maxLength={120}
            placeholder={request.kind === 'move' ? messages.optional : messages.folderPlaceholder}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="storage-actions">
          <button type="button" className="text-button" onClick={onClose}>
            {messages.cancel}
          </button>
          <button type="submit" className="export-button" disabled={!valid}>
            {request.kind === 'create'
              ? messages.createFolder
              : request.kind === 'rename'
                ? messages.rename
                : messages.move}
          </button>
        </div>
      </form>
    </dialog>
  );
}
