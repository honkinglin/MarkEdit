import { messages } from '../i18n';
import { Suspense, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  CheckSquare,
  FileArchive,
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
import { TagDialog, useOpened } from './lazyDialogs';
import { applyTagStates, libraryView, tagCounts, tagsOf } from '../lib/library';
import type { SortOrder } from '../lib/library';

const ORDER_KEY = 'markedit-library-order';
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
  onCreate: () => void;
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

  function row(doc: DocumentRecord) {
    const name = doc.name || messages.untitledMd;
    const docTags = tagsOf(doc);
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
      <div className="section-label">
        <span>
          {trash
            ? messages.restoreAnytimeTrashIsNeverClearedAutomatically
            : (activeTag ?? messages.yourDocuments)}
        </span>
        {!trash && (
          <span className="section-actions">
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
            {view.pinned.map(row)}
            {view.others.length > 0 && <div className="list-heading">{messages.others}</div>}
          </>
        )}
        {view.others.map(row)}
        {visible.length === 0 && (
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
