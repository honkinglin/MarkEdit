import { messages } from '../i18n';
import { Suspense, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  CheckSquare,
  ChevronRight,
  FileArchive,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  FileText,
  GitCompare,
  Leaf,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentMeta, DocumentRecord } from '../lib/documents';
import { MenuButton } from './MenuButton';
import type { MenuEntry } from './MenuButton';
import { FolderDialog, TagDialog, useOpened } from './lazyDialogs';
import type { FolderRequest } from './FolderDialog';
import {
  folderOf,
  folderTree,
  isWithin,
  movedPath,
  parentFolder,
  readExtraFolders,
  saveExtraFolders,
} from '../lib/folders';
import type { FolderNode } from '../lib/folders';
import { applyTagStates, libraryView, tagCounts, tagsOf } from '../lib/library';
import type { SortOrder } from '../lib/library';

const ORDER_KEY = 'markedit-library-order';
const COLLAPSED_KEY = 'markedit-folders-collapsed';
const DRAG_TYPE = 'application/x-markedit-document';
const sameFolder = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
function readCollapsed() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);
  } catch {
    return new Set<string>();
  }
}
const indent = (depth: number) => ({ '--depth': depth }) as CSSProperties;
function readOrder(): SortOrder {
  try {
    const value = localStorage.getItem(ORDER_KEY);
    return value === 'name' || value === 'created' ? value : 'updated';
  } catch {
    return 'updated';
  }
}

interface Props {
  documents: DocumentRecord[];
  active: DocumentRecord | null;
  busy: boolean;
  locale: string;
  onSelect: (id: string) => void;
  /** Creates a document, in `folder` when given. */
  onCreate: (folder?: string) => void;
  onRestore: (doc: DocumentRecord) => void;
  onOrganize: (ids: string[], update: (doc: DocumentRecord) => DocumentMeta) => void;
  onTrash: (ids: string[]) => void;
  onExport: (ids: string[]) => void;
  /** Compares the open document with another one. */
  onCompare: (id: string) => void;
  /** Replaces the "saved in this browser" note while Dropbox sync is on. */
  syncBadge?: string | null;
  onOpenStorage?: () => void;
  onClose: () => void;
}
export function DocumentSidebar({
  documents,
  active,
  busy,
  locale,
  onSelect,
  onCreate,
  onRestore,
  onOrganize,
  onTrash,
  onExport,
  onCompare,
  syncBadge,
  onOpenStorage,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const [trash, setTrash] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [order, setOrder] = useState(readOrder);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [tagging, setTagging] = useState<string[]>([]);
  const tagDialogMounted = useOpened(tagging.length > 0);
  const [extraFolders, setExtraFolders] = useState(readExtraFolders);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [folderRequest, setFolderRequest] = useState<FolderRequest | null>(null);
  const folderDialogMounted = useOpened(folderRequest !== null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  useEffect(() => saveExtraFolders(extraFolders), [extraFolders]);
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    } catch {
      // Which folders are open is a convenience.
    }
  }, [collapsed]);
  // The open document's folder is always expanded.
  const activeFolder = active ? folderOf(active) : '';
  useEffect(() => {
    if (!activeFolder) return;
    setCollapsed((value) => {
      const next = new Set([...value].filter((path) => !isWithin(activeFolder, path)));
      return next.size === value.size ? value : next;
    });
  }, [activeFolder]);

  // The open document's name and tags can be ahead of the stored list.
  const current = useMemo(
    () => documents.map((doc) => (doc.id === active?.id ? { ...doc, ...active } : doc)),
    [documents, active],
  );
  const tags = useMemo(() => tagCounts(current, locale), [current, locale]);
  // A filter for a tag that no longer exists shows everything again.
  const activeTag =
    tag && tags.some((entry) => entry.name.toLocaleLowerCase() === tag.toLocaleLowerCase())
      ? tag
      : null;
  const view = libraryView(current, { query, tag: activeTag, trash, order, locale });
  const visible = [...view.pinned, ...view.others];
  // Folders show as a tree unless searching, filtering by tag, or in the trash.
  const tree = !trash && !query && !activeTag;
  const folders = useMemo(
    () => folderTree(current, extraFolders, locale),
    [current, extraFolders, locale],
  );
  const chosen = visible.filter((doc) => selected.has(doc.id)).map((doc) => doc.id);

  function changeOrder(next: SortOrder) {
    setOrder(next);
    try {
      localStorage.setItem(ORDER_KEY, next);
    } catch {
      // The order is a convenience.
    }
  }
  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }
  function toggleSelected(id: string) {
    setSelected((value) => {
      const next = new Set(value);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const togglePin = (ids: string[], pinned: boolean) => onOrganize(ids, () => ({ pinned }));

  const orders: { id: SortOrder; label: string }[] = [
    { id: 'updated', label: messages.sortByEdited },
    { id: 'name', label: messages.sortByName },
    { id: 'created', label: messages.sortByCreated },
  ];

  function row(doc: DocumentRecord, depth = 0) {
    const name = doc.name || messages.untitledMd;
    // Outside the tree, a document's folder is shown with its tags.
    const docTags = [...(!tree && folderOf(doc) ? [folderOf(doc)] : []), ...tagsOf(doc)];
    if (trash)
      return (
        <div className="document-row" key={doc.id}>
          <FileText size={16} />
          <span className="document-name">{name}</span>
          <button
            title={messages.restoreDocument}
            aria-label={messages.restoreNamedDocument(doc.name)}
            disabled={busy}
            onClick={() => {
              onRestore(doc);
              setTrash(false);
            }}
          >
            <RotateCcw size={15} />
          </button>
        </div>
      );
    const actions: MenuEntry[] = [
      {
        label: doc.pinned ? messages.unpin : messages.pin,
        icon: doc.pinned ? PinOff : Pin,
        disabled: busy,
        run: () => togglePin([doc.id], !doc.pinned),
      },
      { label: messages.editTags, icon: Tag, disabled: busy, run: () => setTagging([doc.id]) },
      {
        label: messages.moveToFolder,
        icon: FolderInput,
        disabled: busy,
        run: () =>
          setFolderRequest({ kind: 'move', ids: [doc.id], label: name, current: folderOf(doc) }),
      },
      ...(active && doc.id !== active.id
        ? [{ label: messages.compareWithOpen, icon: GitCompare, run: () => onCompare(doc.id) }]
        : []),
      {
        label: messages.selectDocuments,
        icon: CheckSquare,
        run: () => {
          setSelecting(true);
          setSelected(new Set([doc.id]));
        },
      },
      'separator',
      {
        label: messages.moveToTrash,
        icon: Trash2,
        danger: true,
        disabled: busy,
        run: () => onTrash([doc.id]),
      },
    ];
    return (
      <div
        className={`document-row ${doc.id === active?.id ? 'selected' : ''}${selecting ? ' is-selecting' : ''}`}
        key={doc.id}
        style={depth ? indent(depth) : undefined}
      >
        {selecting ? (
          <label className="document-item">
            <input
              type="checkbox"
              checked={selected.has(doc.id)}
              onChange={() => toggleSelected(doc.id)}
            />
            <span className="document-label">
              <span className="document-title">{name}</span>
              {docTags.length > 0 && <span className="document-tags">{docTags.join(' · ')}</span>}
            </span>
          </label>
        ) : (
          <>
            <button
              className="document-item"
              disabled={busy}
              aria-current={doc.id === active?.id ? 'page' : undefined}
              onClick={() => onSelect(doc.id)}
              draggable={!busy}
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_TYPE, doc.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
            >
              {doc.pinned ? <Pin size={15} className="pin-icon" /> : <FileText size={16} />}
              <span className="document-label">
                <span className="document-title">{name}</span>
                {docTags.length > 0 && <span className="document-tags">{docTags.join(' · ')}</span>}
              </span>
              {doc.id === active?.id && <span className="active-dot" />}
            </button>
            <MenuButton
              label={messages.actionsFor(name)}
              icon={<MoreHorizontal size={15} />}
              className="icon-button row-menu"
              items={actions}
              floating
            />
          </>
        )}
      </div>
    );
  }

  function moveTo(ids: string[], folder: string) {
    onOrganize(ids, () => ({ folder }));
    if (folder) expand(folder);
  }
  function expand(path: string) {
    setCollapsed((value) => new Set([...value].filter((entry) => !isWithin(path, entry))));
  }
  function renameFolder(from: string, to: string) {
    // Trashed documents move too, so restoring one puts it back in the renamed folder.
    const ids = current.filter((doc) => isWithin(folderOf(doc), from)).map((doc) => doc.id);
    if (ids.length) onOrganize(ids, (doc) => ({ folder: movedPath(folderOf(doc), from, to) }));
    setExtraFolders((value) => value.map((path) => movedPath(path, from, to)));
    setCollapsed((value) => new Set([...value].map((path) => movedPath(path, from, to))));
  }
  /** Drop targets: a folder, or '' (the section heading) for the top level. */
  const dropProps = (folder: string) => ({
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDropTarget(folder);
    },
    onDragLeave: () => setDropTarget((value) => (value === folder ? null : value)),
    onDrop: (event: DragEvent) => {
      const id = event.dataTransfer.getData(DRAG_TYPE);
      setDropTarget(null);
      if (!id) return;
      event.preventDefault();
      const doc = current.find((entry) => entry.id === id);
      if (doc && !sameFolder(folderOf(doc), folder)) moveTo([id], folder);
    },
  });
  const others = (folder: string) => view.others.filter((doc) => sameFolder(folderOf(doc), folder));
  function folderRow(node: FolderNode) {
    const open = !collapsed.has(node.path);
    const children = folders.filter((child) => sameFolder(parentFolder(child.path), node.path));
    const actions: MenuEntry[] = [
      {
        label: messages.newDocumentHere,
        icon: Plus,
        disabled: busy,
        run: () => {
          expand(node.path);
          onCreate(node.path);
        },
      },
      {
        label: messages.newSubfolder,
        icon: FolderPlus,
        run: () => setFolderRequest({ kind: 'create', parent: node.path }),
      },
      {
        label: messages.renameFolder,
        icon: Pencil,
        disabled: busy,
        run: () => setFolderRequest({ kind: 'rename', path: node.path }),
      },
      ...(node.total === 0
        ? ([
            'separator',
            {
              label: messages.deleteEmptyFolder,
              icon: Trash2,
              danger: true,
              run: () =>
                setExtraFolders((value) => value.filter((path) => !isWithin(path, node.path))),
            },
          ] satisfies MenuEntry[])
        : []),
    ];
    return (
      <div key={`folder:${node.path}`} role="group" aria-label={node.name}>
        <div
          className={`folder-row${dropTarget === node.path ? ' is-drop-target' : ''}`}
          style={indent(node.depth)}
          {...dropProps(node.path)}
        >
          <button
            className="folder-item"
            aria-expanded={open}
            onClick={() =>
              setCollapsed((value) => {
                const next = new Set(value);
                if (open) next.add(node.path);
                else next.delete(node.path);
                return next;
              })
            }
          >
            <ChevronRight size={14} className="folder-chevron" />
            <Folder size={15} />
            <span className="folder-title" aria-hidden="true">
              {node.name}
            </span>
            <span className="folder-count" aria-hidden="true">
              {node.total}
            </span>
            <span className="sr-only">{messages.folderSummary(node.name, node.total)}</span>
          </button>
          <MenuButton
            label={messages.folderActions(node.name)}
            icon={<MoreHorizontal size={15} />}
            className="icon-button row-menu"
            items={actions}
            floating
          />
        </div>
        {open && (
          <>
            {children.map(folderRow)}
            {others(node.path).map((doc) => row(doc, node.depth + 1))}
          </>
        )}
      </div>
    );
  }

  return (
    <aside className="sidebar" aria-label={messages.documentLibrary}>
      <div className="brand">
        <span className="brand-mark">
          <Leaf size={22} />
        </span>
        MarkEdit<span className="brand-dot">.</span>
        <button
          className="mobile-close icon-button"
          aria-label={messages.closeDocumentLibrary}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <div className="library-tabs">
        <button
          aria-pressed={!trash}
          onClick={() => {
            setTrash(false);
            stopSelecting();
          }}
        >
          <BookOpen size={15} />
          {messages.documents} {documents.filter((doc) => doc.deletedAt === null).length}
        </button>
        <button
          aria-pressed={trash}
          onClick={() => {
            setTrash(true);
            stopSelecting();
          }}
        >
          <Trash2 size={15} />
          {messages.trash} {documents.filter((doc) => doc.deletedAt !== null).length}
        </button>
      </div>
      <label className="document-search">
        <Search size={14} />
        <input
          aria-label={messages.searchDocuments}
          placeholder={messages.searchTitlesOrContent}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <button
        className="new-document"
        onClick={() => {
          setTrash(false);
          setQuery('');
          setTag(null);
          stopSelecting();
          onCreate();
        }}
        disabled={busy}
      >
        <Plus size={16} />
        {messages.newDocument}
      </button>
      {!trash && tags.length > 0 && (
        <div className="tag-filter" role="group" aria-label={messages.filterByTag}>
          <button aria-pressed={activeTag === null} onClick={() => setTag(null)}>
            {messages.allDocuments}
          </button>
          {tags.map((entry) => (
            <button
              key={entry.name}
              aria-pressed={activeTag?.toLocaleLowerCase() === entry.name.toLocaleLowerCase()}
              onClick={() =>
                setTag(
                  activeTag?.toLocaleLowerCase() === entry.name.toLocaleLowerCase()
                    ? null
                    : entry.name,
                )
              }
            >
              {entry.name}
              <span className="tag-count">{entry.count}</span>
            </button>
          ))}
        </div>
      )}
      <div
        className={`section-label${dropTarget === '' ? ' is-drop-target' : ''}`}
        {...(tree ? dropProps('') : {})}
      >
        <span>
          {trash
            ? messages.restoreAnytimeTrashIsNeverClearedAutomatically
            : (activeTag ?? messages.yourDocuments)}
        </span>
        {!trash && (
          <span className="section-actions">
            <button
              className="icon-button"
              aria-label={messages.newFolder}
              title={messages.newFolder}
              onClick={() => setFolderRequest({ kind: 'create', parent: '' })}
            >
              <FolderPlus size={14} />
            </button>
            {!selecting && visible.length > 0 && (
              <button
                className="icon-button"
                aria-label={messages.selectDocuments}
                title={messages.selectDocuments}
                onClick={() => setSelecting(true)}
              >
                <CheckSquare size={14} />
              </button>
            )}
            <MenuButton
              label={messages.sortDocuments}
              icon={<ArrowUpDown size={14} />}
              items={orders.map((entry) => ({
                label: entry.label,
                checked: order === entry.id,
                run: () => changeOrder(entry.id),
              }))}
            />
          </span>
        )}
      </div>
      <div className="document-list">
        {view.pinned.length > 0 && (
          <>
            <div className="list-heading">{messages.pinned}</div>
            {view.pinned.map((doc) => row(doc))}
            {view.others.length > 0 && <div className="list-heading">{messages.others}</div>}
          </>
        )}
        {tree ? (
          <>
            {folders.filter((node) => node.depth === 0).map(folderRow)}
            {others('').map((doc) => row(doc))}
          </>
        ) : (
          view.others.map((doc) => row(doc))
        )}
        {visible.length === 0 && !(tree && folders.length) && (
          <p className="empty-hint">
            {query || activeTag
              ? messages.noMatchingDocuments
              : trash
                ? messages.trashIsEmpty
                : messages.createADocumentToStartWriting}
          </p>
        )}
      </div>
      {selecting ? (
        <div className="bulk-bar" role="toolbar" aria-label={messages.selectedDocuments}>
          <div className="bulk-summary">
            <label>
              <input
                type="checkbox"
                aria-label={messages.selectAll}
                checked={chosen.length > 0 && chosen.length === visible.length}
                ref={(element) => {
                  if (element)
                    element.indeterminate = chosen.length > 0 && chosen.length < visible.length;
                }}
                onChange={() =>
                  setSelected(
                    chosen.length === visible.length
                      ? new Set()
                      : new Set(visible.map((doc) => doc.id)),
                  )
                }
              />
              {messages.selectedCount(chosen.length)}
            </label>
            <button className="text-button" onClick={stopSelecting}>
              {messages.done}
            </button>
          </div>
          <div className="bulk-actions">
            <button
              className="icon-button"
              aria-label={messages.editTags}
              title={messages.editTags}
              disabled={busy || chosen.length === 0}
              onClick={() => setTagging(chosen)}
            >
              <Tag size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={messages.moveSelectedToFolder}
              title={messages.moveSelectedToFolder}
              disabled={busy || chosen.length === 0}
              onClick={() =>
                setFolderRequest({
                  kind: 'move',
                  ids: chosen,
                  label: messages.selectedCount(chosen.length),
                  current: null,
                })
              }
            >
              <FolderInput size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={messages.pin}
              title={messages.pin}
              disabled={busy || chosen.length === 0}
              onClick={() =>
                togglePin(
                  chosen,
                  !chosen.every((id) => visible.find((doc) => doc.id === id)?.pinned),
                )
              }
            >
              <Pin size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={messages.exportSelected}
              title={messages.exportSelected}
              disabled={busy || chosen.length === 0}
              onClick={() => onExport(chosen)}
            >
              <FileArchive size={15} />
            </button>
            <button
              className="icon-button danger"
              aria-label={messages.moveSelectedToTrash}
              title={messages.moveSelectedToTrash}
              disabled={busy || chosen.length === 0}
              onClick={() => {
                onTrash(chosen);
                stopSelecting();
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ) : (
        <div className="local-badge">
          <span className={syncBadge ? 'is-synced' : undefined} />
          {syncBadge ? (
            <button className="badge-link" onClick={onOpenStorage}>
              {syncBadge}
            </button>
          ) : (
            messages.savedInThisBrowserExportABackup
          )}
        </div>
      )}
      {folderDialogMounted && (
        <Suspense fallback={null}>
          <FolderDialog
            request={folderRequest}
            folders={folders}
            onClose={() => setFolderRequest(null)}
            onCreate={(path) => {
              setFolderRequest(null);
              setExtraFolders((value) => [...value, path]);
              expand(path);
            }}
            onRename={(from, to) => {
              setFolderRequest(null);
              renameFolder(from, to);
            }}
            onMove={(ids, folder) => {
              setFolderRequest(null);
              moveTo(ids, folder);
              if (selecting) stopSelecting();
            }}
          />
        </Suspense>
      )}
      {tagDialogMounted && (
        <Suspense fallback={null}>
          <TagDialog
            documents={current.filter((doc) => tagging.includes(doc.id))}
            known={tags.map((entry) => entry.name)}
            onClose={() => setTagging([])}
            onApply={(states) => {
              const ids = tagging;
              setTagging([]);
              onOrganize(ids, (doc) => ({ tags: applyTagStates(doc, states) }));
            }}
          />
        </Suspense>
      )}
    </aside>
  );
}
