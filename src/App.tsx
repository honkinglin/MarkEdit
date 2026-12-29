import { activateLocale, getSavedLocale, loadLocale, messages, persistLocale } from './i18n';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import {
  ArchiveRestore,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  ChevronDown,
  ClipboardCopy,
  Columns2,
  Download,
  Command as CommandIcon,
  DatabaseBackup,
  FileArchive,
  FileCode2,
  FileType2,
  FileText,
  HardDrive,
  Save,
  Unlink,
  Focus,
  Keyboard,
  History,
  Languages,
  ListTree,
  Moon,
  MoreHorizontal,
  PanelLeft,
  PenLine,
  Plus,
  Printer,
  ScrollText,
  SpellCheck,
  Share2,
  Sun,
  Trash2,
  Type,
  X,
  Waypoints,
  LayoutTemplate,
  FolderInput,
  TextSearch,
  Presentation,
} from 'lucide-react';
import { MarkdownEditor } from './components/MarkdownEditor';
import type { MarkdownEditorHandle } from './components/MarkdownEditor';
import { DeferredPreview } from './components/DeferredPreview';
import { DocumentSidebar } from './components/DocumentSidebar';
import type { Command } from './components/CommandMenu';
import { StatusBar } from './components/StatusBar';
import type { EditorView } from '@codemirror/view';
import { editTable, tableEdits, writingExtensions } from './lib/editorExtensions';
import type { CursorInfo } from './lib/editorExtensions';
import { readGoals, writeGoals } from './lib/writingStats';
import {
  findHeading,
  linkName,
  linkDocuments,
  linksTo,
  newDocumentName,
  renameLinks,
} from './lib/docLinks';
import { HistoryPanel } from './components/HistoryPanel';
import type { IncomingShare } from './components/SharedView';
import { decodeShare, shareData } from './lib/share';
import { findTask } from './lib/tasks';
import { onInstallAvailable, registerServiceWorker } from './lib/pwa';
import type { InstallPromptEvent } from './lib/pwa';
import type { SharedDocument } from './lib/share';
import { MenuButton } from './components/MenuButton';
import type { MenuEntry } from './components/MenuButton';
import { MAX_RATIO, MIN_RATIO, PaneSplitter } from './components/PaneSplitter';
import { usePreviewValue } from './hooks/usePreviewValue';
import { useSoftKeyboard } from './hooks/useSoftKeyboard';
import { useSync } from './hooks/useSync';
import { useScrollSync } from './hooks/useScrollSync';
import { useWorkspace } from './hooks/useWorkspace';
import { useMediaQuery } from './hooks/useMediaQuery';
import { routeDocumentId, routeHeading, useDocumentRoute } from './hooks/useDocumentRoute';
import type { HeadingRename } from './components/RenameHeadingDialog';
import type { ImportSource } from './lib/importNotes';
import { useLocalFiles } from './hooks/useLocalFiles';
import { useFileDrop } from './hooks/useFileDrop';
import {
  CompareDialog,
  ShareDialog,
  StorageDialog,
  TextSettingsDialog,
  GraphDialog,
  TemplateDialog,
  ImportDialog,
  FindReplaceDialog,
  RenameHeadingDialog,
  PresentationView,
  Outline,
  SharedView,
  useOpened,
  CommandMenu,
  preloadCommandMenu,
} from './components/lazyDialogs';
import { applyTextSettings, parseTextSettings } from './lib/textSettings';
import type { TextSettings } from './lib/textSettings';
import type { CompareAction } from './components/CompareDialog';
import {
  SNOOZE,
  backupReminder,
  formatBytes,
  readBackupState,
  requestPersistence,
  writeBackupState,
} from './lib/storage';
import type { BackupState } from './lib/storage';
import { markdownFilename } from './lib/draft';
import { exportBackup, parseBackup, parseBackupImages } from './lib/documents';
import type { DocumentInput } from './lib/documents';
import {
  LARGE_IMAGE_BYTES,
  MAX_SHRINKABLE_BYTES,
  MAX_STORED_IMAGE_BYTES,
  assetPaths,
  cleanupUnusedAssets,
  collectAssets,
  resolveAsset,
  restoreAssets,
  saveImage,
} from './lib/assets';
// Export code is only needed on demand; keep it out of the initial bundle.
const loadExporters = () => import('./lib/exporters');
const loadDocx = () => import('./lib/docx');
import type { Heading } from './lib/headings';

type Mode = 'edit' | 'split' | 'preview';
const NARROW_QUERY = '(max-width: 800px)';

function readPreferences(): {
  dark: boolean;
  ratio: number;
  typewriter: boolean;
  spellcheck: boolean;
  shrinkImages: boolean;
  text: TextSettings;
} {
  try {
    const value = JSON.parse(localStorage.getItem('markedit:preferences') ?? '{}');
    return {
      dark: value.dark === true,
      typewriter: value.typewriter === true,
      spellcheck: value.spellcheck === true,
      shrinkImages: value.shrinkImages !== false,
      text: parseTextSettings(value.text),
      ratio:
        typeof value.ratio === 'number' && Number.isFinite(value.ratio)
          ? Math.max(MIN_RATIO, Math.min(MAX_RATIO, value.ratio))
          : 50,
    };
  } catch {
    return {
      dark: false,
      ratio: 50,
      typewriter: false,
      spellcheck: false,
      shrinkImages: true,
      text: parseTextSettings(null),
    };
  }
}
function downloadText(name: string, content: string | Blob, type = 'text/markdown;charset=utf-8') {
  const url = URL.createObjectURL(
    content instanceof Blob ? content : new Blob([content], { type }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function App() {
  const [language, setLanguage] = useState(getSavedLocale);
  activateLocale(language);
  const [initialRoute] = useState(routeDocumentId);
  const [defaultTitle] = useState(() => document.title);
  const workspace = useWorkspace(initialRoute);
  const { active, documents, status, error, conflict, busy, locked, ready } = workspace;
  const [preferences] = useState(readPreferences);
  const [dark, setDark] = useState(preferences.dark);
  const [ratio, setRatio] = useState(preferences.ratio);
  const [typewriter, setTypewriter] = useState(preferences.typewriter);
  const [spellcheck, setSpellcheck] = useState(preferences.spellcheck);
  const [shrinkImages, setShrinkImages] = useState(preferences.shrinkImages);
  const [textSettings, setTextSettings] = useState(preferences.text);
  const [textSettingsOpen, setTextSettingsOpen] = useState(false);
  const textSettingsMounted = useOpened(textSettingsOpen);
  const [mapOpen, setMapOpen] = useState(false);
  const mapMounted = useOpened(mapOpen);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesMounted = useOpened(templatesOpen);
  const [importOpen, setImportOpen] = useState(false);
  const [importSource, setImportSource] = useState<ImportSource | null>(null);
  const importMounted = useOpened(importOpen);
  const [findAllOpen, setFindAllOpen] = useState(false);
  const findAllMounted = useOpened(findAllOpen);
  const [presenting, setPresenting] = useState(false);
  const presentMounted = useOpened(presenting);
  const narrow = useMediaQuery(NARROW_QUERY);
  const keyboard = useSoftKeyboard(narrow);
  const [mode, setMode] = useState<Mode>(() =>
    window.matchMedia(NARROW_QUERY).matches ? 'edit' : 'split',
  );
  // Split view is unusable on phones, so narrow screens show one pane at a time.
  const view: Mode = narrow && mode === 'split' ? 'edit' : mode;
  const [sidebar, setSidebar] = useState(() => !window.matchMedia(NARROW_QUERY).matches);
  const [focus, setFocus] = useState(false);
  const [panel, setPanel] = useState<'outline' | 'history' | null>(null);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const storageMounted = useOpened(storageOpen);
  const shareMounted = useOpened(sharing);
  const menuMounted = useOpened(menu);
  useEffect(preloadCommandMenu, []);
  /** What the comparison dialog shows: a version of the open document, or another document. */
  const [compare, setCompare] = useState<{ kind: 'version' | 'document'; id: string } | null>(null);
  const compareMounted = useOpened(compare !== null);
  /** The latest sync conflict: this device's copy and the other version's Dropbox file. */
  const [syncConflict, setSyncConflict] = useState<{ id: string; fileId: string } | null>(null);
  const [backupState, setBackupState] = useState(() => readBackupState());
  const [update, setUpdate] = useState<(() => void) | null>(null);
  // A rename that left [[links]] pointing at the old name.
  const [relinkOffer, setRelinkOffer] = useState<{
    from: string;
    to: string;
    links: number;
    documents: number;
  } | null>(null);
  const nameAtFocus = useRef('');
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [incoming, setIncoming] = useState<IncomingShare | null>(() =>
    shareData() ? { status: 'loading' } : null,
  );
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const editor = useRef<MarkdownEditorHandle>(null);
  const shell = useRef<HTMLDivElement>(null);
  const previewContainer = useRef<HTMLDivElement>(null);
  const [syncScroll, setSyncScroll] = useState(true);
  const preview = usePreviewValue(active?.content ?? '', active?.id);
  const { onEditorScroll, onPreviewScroll } = useScrollSync(
    editor,
    previewContainer,
    syncScroll && view === 'split',
    preview,
    active?.id,
  );
  const [outline, setOutline] = useState<{
    content: string;
    headings: Heading[];
  }>({ content: '', headings: [] });
  const receiveHeadings = useCallback(
    (headings: Heading[]) => {
      setOutline({ content: preview, headings });
    },
    [preview],
  );
  const headings = outline.content === preview ? outline.headings : [];
  const headingList = useRef(headings);
  headingList.current = headings;
  const [activeHeading, setActiveHeading] = useState<string | null>(null);
  /** A heading to show once its document is open and the preview has caught up. */
  const [headingRequest, setHeadingRequest] = useState<{ id: string; heading: string } | null>(
    null,
  );
  const [headingRename, setHeadingRename] = useState<HeadingRename | null>(null);
  const headingRenameMounted = useOpened(headingRename !== null);
  const [renamedHeading, setRenamedHeading] = useState<{ index: number; text: string } | null>(
    null,
  );
  // After an outline jump, the scrolling it causes should not move the highlight.
  const headingJump = useRef(0);
  const editorScroll = useCallback(
    (line: number) => {
      onEditorScroll(line);
      if (Date.now() < headingJump.current) return;
      let current: string | null = null;
      for (const heading of headingList.current) {
        if (heading.line > line + 0.01) break;
        current = heading.id;
      }
      setActiveHeading(current);
    },
    [onEditorScroll],
  );
  const previewScroll = useCallback(() => {
    onPreviewScroll();
    const container = previewContainer.current;
    if (!container || Date.now() < headingJump.current) return;
    const top = container.getBoundingClientRect().top + 12;
    let current: string | null = null;
    // At the very bottom, later headings may never reach the top; the last one is current.
    if (
      container.scrollHeight > container.clientHeight &&
      container.scrollTop + container.clientHeight >= container.scrollHeight - 2
    ) {
      setActiveHeading(headingList.current.at(-1)?.id ?? null);
      return;
    }
    for (const heading of headingList.current) {
      const element = container.querySelector(`[id="${CSS.escape(heading.id)}"]`);
      if (!element || element.getBoundingClientRect().top > top) break;
      current = heading.id;
    }
    setActiveHeading(current);
  }, [onPreviewScroll]);
  // Editor features that live in the app: tables, rich paste, typewriter scrolling.
  const editorView = useRef<EditorView | null>(null);
  const [cursor, setCursor] = useState<CursorInfo>({ selection: null, inTable: false });
  const libraryRef = useRef(documents);
  libraryRef.current = documents;
  const editorExtensions = useMemo(
    () =>
      writingExtensions({
        typewriter,
        spellcheck,
        onCursor: setCursor,
        view: editorView,
        documents: () => libraryRef.current,
      }),
    [typewriter, spellcheck],
  );
  // [[Name]] links to other documents become real links in the preview.
  const activeName = active?.name;
  const activeId = active?.id;
  const backlinks = useMemo(
    () =>
      activeName
        ? documents.filter(
            (doc) =>
              doc.deletedAt === null && doc.id !== activeId && linksTo(doc.content, activeName),
          )
        : [],
    [documents, activeId, activeName],
  );
  const linkedPreview = useMemo(
    () => linkDocuments(preview, documents, messages.createLinkedDocument),
    // The hint is translated, so it changes with the language.
    [preview, documents, language],
  );
  const [goals, setGoals] = useState(readGoals);
  const [goalEditor, setGoalEditor] = useState(false);
  function setGoal(goal: number | null) {
    if (!active) return;
    const next = { ...goals };
    if (goal === null) delete next[active.id];
    else next[active.id] = goal;
    setGoals(next);
    writeGoals(next);
  }
  const tableCommand = (edit: Parameters<typeof editTable>[1]) => () => {
    const view = editorView.current;
    if (view && editTable(view, edit)) view.focus();
  };
  // Exports read the rendered preview, so they wait until it reflects the latest edit.
  const committedPreview = useRef(preview);
  const latestContent = useRef(active?.content ?? '');
  latestContent.current = active?.content ?? '';
  useEffect(() => {
    committedPreview.current = preview;
  }, [preview]);
  const notify = useCallback((text: string) => setNotice({ text, key: Date.now() }), []);
  /** Stores an image, made smaller first when it is large and the setting is on. */
  const storeImage = useCallback(
    async (file: Blob) => {
      if (!shrinkImages || file.size <= LARGE_IMAGE_BYTES) {
        if (file.size > MAX_STORED_IMAGE_BYTES) throw new Error(messages.imageStillTooLarge);
        return { path: await saveImage(file), size: file.size };
      }
      const smaller = await import('./lib/imageShrink').then(
        ({ shrinkImage }) => shrinkImage(file),
        () => file,
      );
      if (smaller.size > MAX_STORED_IMAGE_BYTES) throw new Error(messages.imageStillTooLarge);
      return { path: await saveImage(smaller), size: smaller.size };
    },
    [shrinkImages],
  );
  const addImage = useCallback(
    async (file: File) => {
      const { path, size } = await storeImage(file);
      if (size !== file.size)
        notify(messages.imageShrunk(formatBytes(file.size, language), formatBytes(size, language)));
      return path;
    },
    [storeImage, language, notify],
  );
  // Changes whenever a document is saved, created, trashed, or restored.
  const changeSignal = useMemo(
    () =>
      documents.reduce((latest, doc) => Math.max(latest, doc.updatedAt, doc.deletedAt ?? 0), 0) +
      documents.length,
    [documents],
  );
  const sync = useSync({
    ready,
    changeSignal,
    syncDocuments: workspace.syncDocuments,
    applySync: workspace.applySync,
    unlinkSync: workspace.unlinkSync,
    onReport: (report) => {
      if (report.conflicts.length) notify(messages.syncConflicts(report.conflicts.join(', ')));
      if (report.conflictPairs.length) setSyncConflict(report.conflictPairs.at(-1)!);
    },
  });
  const conflictPair = (() => {
    if (!syncConflict) return null;
    const mine = documents.find((doc) => doc.id === syncConflict.id && doc.deletedAt === null);
    const theirs = documents.find(
      (doc) => doc.sync?.fileId === syncConflict.fileId && doc.deletedAt === null,
    );
    return mine && theirs ? { mine, theirs } : null;
  })();
  // The dialog keeps showing its last content while it closes.
  const lastCompare = useRef<{
    title: string;
    otherLabel: string;
    other: string;
    actions: CompareAction[];
  } | null>(null);
  const compareView = (() => {
    if (!compare || !active) return lastCompare.current;
    if (compare.kind === 'version') {
      const snapshot = active.snapshots.find((entry) => entry.id === compare.id);
      if (!snapshot) return lastCompare.current;
      return (lastCompare.current = {
        title: messages.compareVersionTitle,
        otherLabel: messages.compareVersionLabel(
          new Date(snapshot.createdAt).toLocaleString(language === 'zh' ? 'zh-CN' : 'en'),
        ),
        other: snapshot.content,
        actions: [
          {
            label: messages.restoreThisVersion,
            run: () => {
              setCompare(null);
              void run(workspace.restoreVersion(snapshot.id), messages.versionRestored);
            },
          },
        ],
      });
    }
    const other = documents.find((doc) => doc.id === compare.id && doc.deletedAt === null);
    if (!other || other.id === active.id) return lastCompare.current;
    return (lastCompare.current = {
      title: messages.compareTitle(other.name),
      otherLabel: `“${other.name}”`,
      other: other.content,
      actions: [
        {
          label: messages.compareTrashOther(other.name),
          danger: true,
          run: () => {
            setCompare(null);
            void run(workspace.removeMany([other.id]), messages.documentTrashed);
          },
        },
      ],
    });
  })();
  const syncOn = sync.state.status !== 'off' && sync.state.status !== 'unavailable';
  const syncBadge = !syncOn
    ? null
    : sync.state.status === 'syncing' || sync.state.status === 'connecting'
      ? messages.syncBadgeSyncing
      : ['reconnect', 'paused', 'error'].includes(sync.state.status)
        ? messages.syncBadgeAttention
        : messages.syncBadge;
  const recovered = workspace.recovered;
  useEffect(() => {
    if (recovered)
      notify(
        recovered.kind === 'applied'
          ? messages.recoveredEdits(recovered.name)
          : messages.recoveredCopy(recovered.name),
      );
  }, [recovered, notify]);
  const files = useLocalFiles(workspace, notify);
  const importNotes = (source: ImportSource | null) => {
    setImportSource(source);
    setImportOpen(true);
  };
  const dragging = useFileDrop(files.openEntries, importNotes, ready && incoming === null);

  useEffect(() => {
    registerServiceWorker((activate) => setUpdate(() => activate));
    return onInstallAvailable(setInstallPrompt);
  }, []);
  function applyUpdate() {
    // Save first: activating the new version reloads every open tab.
    void workspace
      .flush()
      .catch(() => undefined)
      .then(() => update?.());
  }
  function install() {
    if (!installPrompt) return;
    void installPrompt.prompt().then(() => setInstallPrompt(null));
  }

  // Share links open a read-only view, whether the app was just loaded or already open.
  useEffect(() => {
    let current = 0;
    const read = () => {
      const data = shareData();
      const request = ++current;
      if (!data) {
        setIncoming(null);
        return;
      }
      setIncoming({ status: 'loading' });
      void decodeShare(data)
        .then((document) => request === current && setIncoming({ status: 'ready', document }))
        .catch(() => request === current && setIncoming({ status: 'error' }));
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useDocumentRoute({
    active,
    documents,
    ready,
    paused: incoming !== null,
    defaultTitle,
    onNavigate: workspace.switchDocument,
    onHeading: (id, heading) => setHeadingRequest({ id, heading }),
    onMissing: () => notify(messages.documentNotFound),
  });
  // Once per session, quietly delete stored images that no document or snapshot uses.
  const exportAll = useRef(workspace.exportAll);
  exportAll.current = workspace.exportAll;
  const cleanedAssets = useRef(false);
  useEffect(() => {
    if (!ready || cleanedAssets.current) return;
    const idle = (run: () => void) =>
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(run, { timeout: 30_000 })
        : setTimeout(run, 2_000);
    const timer = setTimeout(
      () =>
        idle(() => {
          if (cleanedAssets.current) return;
          cleanedAssets.current = true;
          void exportAll
            .current()
            .then((records) =>
              cleanupUnusedAssets(
                records.flatMap((record) => [
                  record.content,
                  ...record.snapshots.map((snapshot) => snapshot.content),
                ]),
              ),
            )
            .catch(() => undefined);
        }),
      5_000,
    );
    return () => clearTimeout(timer);
  }, [ready]);
  const closeShared = useCallback(() => {
    // Drop the fragment without adding a history entry, so Back does not reopen it.
    history.replaceState(null, '', window.location.pathname + window.location.search);
    setIncoming(null);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (narrow) setSidebar(false);
  }, [narrow]);
  useEffect(() => {
    try {
      localStorage.setItem(
        'markedit:preferences',
        JSON.stringify({ dark, ratio, typewriter, spellcheck, shrinkImages, text: textSettings }),
      );
    } catch {
      /* Preferences are optional; document storage has its own error handling. */
    }
  }, [dark, ratio, typewriter, spellcheck, shrinkImages, textSettings]);
  useEffect(() => applyTextSettings(textSettings), [textSettings]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  async function toggleLanguage() {
    const next = language === 'en' ? 'zh' : 'en';
    await loadLocale(next);
    persistLocale(next);
    setLanguage(next);
  }
  const updateBackupState = (patch: Partial<BackupState>) =>
    setBackupState((state) => {
      const next = { ...state, ...patch };
      writeBackupState(next);
      return next;
    });
  /**
   * After the first deliberate save, create, or open, ask the browser to keep
   * this site's data. It is asked once: some browsers show a prompt.
   */
  function protectStorage() {
    try {
      if (localStorage.getItem('markedit-persist-asked')) return;
      localStorage.setItem('markedit-persist-asked', '1');
    } catch {
      return;
    }
    void navigator.storage
      ?.persisted?.()
      .then((persisted) => (persisted ? true : requestPersistence()))
      .catch(() => undefined);
  }
  function save() {
    protectStorage();
    void workspace
      .flush()
      .then(async () => {
        const doc = workspace.peek();
        const link = files.linked;
        if (doc && link?.id === doc.id) {
          if (await files.writeLinked(doc)) notify(messages.savedToFile(link.name));
        } else notify(messages.documentSaved);
      })
      .catch(() => undefined);
  }
  const saveShortcut = useRef(save);
  saveShortcut.current = save;
  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setMenu((open) => !open);
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFindAllOpen(true);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveShortcut.current();
      }
      if (event.key === 'Escape') setFocus(false);
    };
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, []);

  async function run(promise: Promise<boolean>, message: string) {
    if (await promise) notify(message);
  }
  /** After the title field loses focus: offer to update links to the old name. */
  function offerRelink(id: string, name: string) {
    // A pending offer keeps its original name through further renames.
    const from = relinkOffer?.from ?? nameAtFocus.current;
    const open = documents.filter((doc) => doc.deletedAt === null);
    const stillNamed = open.some((doc) => doc.id !== id && linkName(doc.name) === linkName(from));
    if (!linkName(from) || linkName(from) === linkName(name) || stillNamed) {
      setRelinkOffer(null);
      return;
    }
    let links = 0;
    let linking = 0;
    for (const doc of open) {
      const count = renameLinks(
        doc.id === id ? (active?.content ?? '') : doc.content,
        from,
        name,
      ).count;
      links += count;
      if (count) linking += 1;
    }
    setRelinkOffer(links ? { from, to: name, links, documents: linking } : null);
  }
  async function relink() {
    if (!relinkOffer) return;
    const { from, to } = relinkOffer;
    setRelinkOffer(null);
    const count = await workspace.relink((doc) => renameLinks(doc.content, from, to));
    if (count !== null) notify(messages.linksUpdated(count));
  }
  function create(folder?: string) {
    protectStorage();
    if (narrow) setSidebar(false);
    void run(
      workspace.create(folder ? { name: messages.untitledMd, content: '', folder } : undefined),
      messages.documentCreated,
    );
  }
  async function importDocuments(inputs: DocumentInput[], failedImages: number) {
    protectStorage();
    const created = await workspace.createMany(inputs);
    if (!created) return false;
    if (narrow) setSidebar(false);
    notify(messages.importDone(created.length));
    if (failedImages) workspace.setError(messages.importFailedImages(failedImages));
    return true;
  }
  function createFromTemplate(input: DocumentInput) {
    protectStorage();
    setTemplatesOpen(false);
    if (narrow) setSidebar(false);
    void run(
      workspace.create({ ...input, name: markdownFilename(input.name) }),
      messages.documentCreated,
    );
  }
  async function saveAsTemplate() {
    const { isTemplate } = await import('./lib/templates');
    const doc = workspace.peek();
    if (!doc) return;
    protectStorage();
    // Next to the templates there are, whichever language their folder is named in.
    const existing = documents.find((other) => other.deletedAt === null && isTemplate(other));
    const folder = existing?.folder?.split('/')[0] ?? messages.templates;
    const { name, content, tags } = doc;
    void run(workspace.create({ name, content, tags, folder }), messages.savedAsTemplate);
  }
  /** Clicking a [[link]] to a document that does not exist yet creates it. */
  function followLink(event: ReactMouseEvent<HTMLElement>) {
    const link = (event.target as HTMLElement).closest('a');
    // Following the same heading link again does not change the address.
    if (active && link?.hash === window.location.hash && routeDocumentId() === active.id) {
      const heading = routeHeading();
      if (heading) setHeadingRequest({ id: active.id, heading });
      return;
    }
    const name = newDocumentName(link?.getAttribute('href'));
    if (!name) return;
    event.preventDefault();
    if (!ready || busy) return;
    // The preview can be a moment behind the library.
    const existing = documents.find(
      (doc) => doc.deletedAt === null && linkName(doc.name) === linkName(name),
    );
    if (existing) {
      openDocument(existing.id);
      return;
    }
    protectStorage();
    void workspace
      .create({ name: markdownFilename(name), content: `# ${name}\n\n`, folder: active?.folder })
      .then((created) => {
        if (!created) return;
        notify(messages.documentCreated);
        // Start writing below the heading.
        whenEditorReady(() => editor.current?.jumpToLine(3));
      });
  }
  /** Ticks a task by editing its source, so undo works. Stable, for the memoized preview. */
  const toggleTask = useCallback(
    (line: number, checked: boolean) => {
      const view = editorView.current;
      if (!view || locked) return;
      const text = view.state.doc.toString();
      // The preview can be a moment behind; only touch the line it shows.
      if (
        text !== preview &&
        text.split('\n', line)[line - 1] !== preview.split('\n', line)[line - 1]
      )
        return;
      const at = findTask(text, line, !checked);
      if (at === null) return;
      view.dispatch({
        changes: { from: at, to: at + 1, insert: checked ? 'x' : ' ' },
        userEvent: 'input',
      });
    },
    [locked, preview],
  );
  // The picker must open inside the click, so choose the path synchronously.
  function openFiles() {
    protectStorage();
    if (files.supported) void files.openWithPicker();
    else fileInput.current?.click();
  }
  function saveToFile() {
    const doc = workspace.peek();
    if (!doc) return;
    if (files.supported) void files.saveAs(doc, markdownFilename(doc.name));
    else download();
  }
  function download() {
    if (!active) return;
    downloadText(markdownFilename(active.name), active.content);
    notify(messages.markdownExported);
  }
  const hasLocalImages = useMemo(() => assetPaths(preview).length > 0, [preview]);
  const baseName = active ? markdownFilename(active.name).replace(/\.md$/i, '') : '';
  async function renderedArticle() {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const deadline = Date.now() + 4000;
    while (committedPreview.current !== latestContent.current && Date.now() < deadline)
      await frame();
    const article = () => previewContainer.current?.querySelector<HTMLElement>('.markdown-body');
    // Right after startup the preview itself may still be loading.
    while (!article() && Date.now() < deadline) await frame();
    // Formulas and diagrams render asynchronously; give them a moment to finish.
    while (article()?.querySelector('.formula-loading, .diagram-loading') && Date.now() < deadline)
      await frame();
    const result = article();
    if (!result) throw new Error('Preview unavailable');
    return result;
  }
  async function exportWith(task: () => Promise<string | void>) {
    try {
      const message = await task();
      if (message) notify(message);
    } catch {
      workspace.setError(messages.exportFailed);
    }
  }
  const exportZip = () =>
    exportWith(async () => {
      if (!active) return;
      downloadText(
        `${baseName}.zip`,
        await (
          await loadExporters()
        ).markdownArchive([{ name: `${baseName}.md`, content: active.content }]),
      );
      return messages.zipExported;
    });
  const exportDocuments = (ids: string[]) =>
    exportWith(async () => {
      const chosen = documents
        .filter((doc) => ids.includes(doc.id))
        .map((doc) => (doc.id === active?.id ? active : doc));
      if (!chosen.length) return;
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(
        `markedit-${stamp}.zip`,
        await (
          await loadExporters()
        ).markdownArchive(
          chosen.map((doc) => ({
            name: markdownFilename(doc.name),
            content: doc.content,
            folder: doc.folder,
          })),
        ),
      );
      return messages.documentsExported(chosen.length);
    });
  const exportHtmlFile = () =>
    exportWith(async () => {
      if (!active) return;
      downloadText(
        `${baseName}.html`,
        await (await loadExporters()).exportHtml(await renderedArticle(), baseName),
        'text/html;charset=utf-8',
      );
      return messages.htmlExported;
    });
  const exportWord = () =>
    exportWith(async () => {
      if (!active) return;
      const { exportDocx } = await loadDocx();
      downloadText(`${baseName}.docx`, await exportDocx(await renderedArticle(), baseName));
      return messages.wordExported;
    });
  const exportPdf = () =>
    exportWith(async () => {
      if (!active) return;
      const { exportHtml, printHtml } = await loadExporters();
      await printHtml(await exportHtml(await renderedArticle(), baseName), baseName);
    });
  const copyRichText = () =>
    exportWith(async () => {
      if (!active) return;
      try {
        const { copyHtml, richTextHtml } = await loadExporters();
        await copyHtml(await richTextHtml(await renderedArticle()), active.content);
      } catch {
        return messages.copyFailed;
      }
      return messages.richTextCopied;
    });
  const copyMarkdown = () =>
    exportWith(async () => {
      if (!active) return;
      try {
        await navigator.clipboard.writeText(active.content);
      } catch {
        return messages.copyFailed;
      }
      return messages.markdownCopied;
    });
  const exportItems: MenuEntry[] = [
    { label: messages.markdownFile, icon: FileText, run: download },
    ...(hasLocalImages
      ? ([
          { label: messages.markdownWithImages, icon: FileArchive, run: () => void exportZip() },
        ] satisfies MenuEntry[])
      : []),
    { label: messages.htmlFile, icon: FileCode2, run: () => void exportHtmlFile() },
    { label: messages.wordFile, icon: FileType2, run: () => void exportWord() },
    { label: messages.pdfFile, icon: Printer, run: () => void exportPdf() },
    'separator',
    { label: messages.copyAsRichText, icon: Type, run: () => void copyRichText() },
    { label: messages.copyMarkdown, icon: ClipboardCopy, run: () => void copyMarkdown() },
  ];
  async function backup() {
    try {
      const records = await workspace.exportAll();
      downloadText(
        `markedit-backup-${new Date().toISOString().slice(0, 10)}.json`,
        exportBackup(
          records,
          await collectAssets(
            records.flatMap((record) => [
              record.content,
              ...record.snapshots.map((snapshot) => snapshot.content),
            ]),
          ),
        ),
        'application/json;charset=utf-8',
      );
      notify(messages.backupComplete(records.length));
      updateBackupState({ lastBackupAt: Date.now(), snoozedUntil: 0 });
    } catch {
      /* The workspace displays persistence errors. */
    }
  }
  async function importFile(file: File | undefined, isBackup = false) {
    if (!file) return;
    if (!(isBackup ? /\.json$/i : /\.(md|markdown|txt)$/i).test(file.name)) {
      workspace.setError(
        isBackup ? messages.chooseAMarkEditJSONBackup : messages.chooseAMarkdownOrTextFile,
      );
      return;
    }
    if (file.size > (isBackup ? 50 : 1) * 1024 * 1024) {
      workspace.setError(
        isBackup ? messages.backupsMustBe50MBOrSmaller : messages.markdownFilesMustBe1MBOr,
      );
      return;
    }
    try {
      const content = await file.text();
      if (isBackup) {
        // Validate everything before writing images, so a bad backup changes nothing.
        try {
          parseBackup(content);
          await restoreAssets(parseBackupImages(content));
        } catch (error) {
          workspace.setError(
            error instanceof Error && !(error instanceof SyntaxError)
              ? error.message
              : messages.invalidBackup,
          );
          return;
        }
      }
      await run(
        isBackup ? workspace.importBackup(content) : workspace.create({ name: file.name, content }),
        isBackup ? messages.backupImported : messages.importedAsANewDocument,
      );
    } catch {
      workspace.setError(messages.fileReadFailed);
    }
  }
  function jump(heading: Heading) {
    setActiveHeading(heading.id);
    headingJump.current = Date.now() + 1000;
    if (view !== 'preview') editor.current?.jumpToLine(heading.line);
    const target = previewContainer.current?.querySelector<HTMLElement>(`[id="${heading.id}"]`);
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  const outlineCurrent = !!active && outline.content === active.content;
  useEffect(() => {
    if (!headingRequest || !active) return;
    if (headingRequest.id !== active.id) {
      setHeadingRequest(null);
      return;
    }
    if (!outlineCurrent) return;
    setHeadingRequest(null);
    const { heading } = headingRequest;
    const target = findHeading(outline.headings, heading);
    if (target) {
      if (view === 'preview') jump(target);
      else whenEditorReady(() => jump(target));
    }
    // Obsidian's links to single blocks (`#^id`) open the document.
    else if (!heading.startsWith('^')) notify(messages.headingNotFound(heading));
    // Only a request or a document that has caught up should jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headingRequest, active?.id, outlineCurrent]);
  /** Moves an outline section; resolves to its new index in the outline, or null. */
  async function moveOutlineSection(from: number, to: number) {
    const expected = headings[from]?.line;
    const { moveSection, sectionHeadings } = await import('./lib/sectionMove');
    // Only while the outline matches the text, so indexes point at the right headings.
    const doc = workspace.peek();
    if (!doc || outline.content !== doc.content) return null;
    if (sectionHeadings(doc.content)[from]?.line !== expected) return null;
    const moved = moveSection(doc.content, from, to);
    if (!moved) return null;
    workspace.edit({ content: moved.content });
    if (view !== 'preview') editor.current?.scrollToLine(moved.line);
    const index = sectionHeadings(moved.content).findIndex(
      (heading) => heading.line === moved.line,
    );
    return index < 0 ? null : index;
  }
  const libraryNow = () => {
    const open = workspace.peek();
    return documents.map((doc) => (doc.id === open?.id ? open : doc));
  };
  /** Asks for a heading's new text: one from the outline, or the one the cursor is under. */
  async function askHeadingName(from?: number) {
    const [{ headingSource, headingLinks }, { sectionHeadings }] = await Promise.all([
      import('./lib/headingRename'),
      import('./lib/sectionMove'),
    ]);
    const doc = workspace.peek();
    if (!doc || (from !== undefined && outline.content !== doc.content)) return;
    const found = sectionHeadings(doc.content);
    let index = from ?? -1;
    if (from === undefined) {
      const state = view === 'preview' ? undefined : editorView.current?.state;
      const line = state
        ? state.doc.lineAt(state.selection.main.head).number
        : (headings.find((heading) => heading.id === activeHeading)?.line ?? 0);
      index = found.filter((heading) => heading.line <= line).length - 1;
    }
    const heading = found[index];
    if (!heading) {
      notify(messages.noHeadingAtCursor);
      return;
    }
    const text = headingSource(doc.content, heading.line);
    if (text === null) {
      notify(messages.headingNotRenamable);
      return;
    }
    setHeadingRename({
      index,
      line: heading.line,
      text,
      ...headingLinks(libraryNow(), doc.id, index),
      fromOutline: from !== undefined,
    });
  }
  async function renameHeadingTo(request: HeadingRename, text: string) {
    const { headingSource, renameHeading } = await import('./lib/headingRename');
    const doc = workspace.peek();
    if (!doc) return false;
    // Another tab or a sync may have changed the document under the dialog.
    if (headingSource(doc.content, request.line) !== request.text) return false;
    const renamed = renameHeading(libraryNow(), doc.id, request.index, text);
    if (!renamed) return false;
    setHeadingRename(null);
    const count = await workspace.relink(renamed.update);
    if (count === null) return true;
    if (request.fromOutline) setRenamedHeading({ index: request.index, text: renamed.heading });
    notify(messages.headingRenamed(count));
    return true;
  }
  async function updateToc() {
    const { updateTableOfContents } = await import('./lib/toc');
    const doc = workspace.peek();
    if (!doc) return;
    const updated = updateTableOfContents(doc.content);
    if (!updated || updated === 'current') {
      notify(updated ? messages.tocCurrent : messages.tocMissing);
      return;
    }
    workspace.edit({ content: updated.content });
    if (view !== 'preview') editor.current?.scrollToLine(updated.line);
    notify(messages.tocUpdated);
  }
  /** Double-clicking the preview opens the matching source line in the editor. */
  function revealSource(event: ReactMouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('a, button, input, textarea, summary, label')) return;
    const block = target.closest<HTMLElement>('[data-source-line]');
    if (!block || !active) return;
    const start = Number(block.dataset.sourceLine);
    const end = Number(block.dataset.sourceEnd ?? start);
    if (!Number.isFinite(start)) return;
    // Within a multi-line block, use the double-clicked word to find its line.
    const word = window.getSelection()?.toString().trim();
    let line = start;
    if (word && end > start) {
      const lines = active.content.split('\n');
      for (let number = start; number <= end; number += 1)
        if (lines[number - 1]?.includes(word)) {
          line = number;
          break;
        }
    }
    const reveal = () => editor.current?.jumpToLine(line);
    if (view === 'preview') {
      setMode(narrow ? 'edit' : 'split');
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    } else reveal();
  }
  /** Shows the source (leaving preview-only mode) before running an editor command. */
  function withSource(command: () => void) {
    if (view === 'preview') {
      setMode(narrow ? 'edit' : 'split');
      requestAnimationFrame(() => requestAnimationFrame(command));
    } else command();
  }
  /**
   * Runs a source command once the editor shows the document that was just opened
   * and accepts input: it is replaced for each document, which takes a few frames.
   */
  function whenEditorReady(command: () => void, frames = 120) {
    const shown = editorView.current;
    if (
      shown?.contentDOM.isContentEditable &&
      shown.state.doc.toString() === workspace.peek()?.content
    )
      withSource(command);
    else if (frames > 0) requestAnimationFrame(() => whenEditorReady(command, frames - 1));
  }
  async function openAtLine(id: string, line: number) {
    setFindAllOpen(false);
    if (id !== active?.id && !(await workspace.switchDocument(id))) return;
    whenEditorReady(() => editor.current?.jumpToLine(line));
  }
  async function replaceEverywhere(
    ids: string[],
    pattern: RegExp,
    replacement: string,
    regexp: boolean,
  ) {
    protectStorage();
    const totals = await workspace.replaceEverywhere(ids, pattern, replacement, regexp);
    if (!totals) return;
    notify(messages.replacedInDocuments(totals.matches, totals.documents));
    setFindAllOpen(false);
  }
  const togglePanel = (next: 'outline' | 'history') =>
    setPanel((current) => (current === next ? null : next));
  const openDocument = (id: string) => {
    if (id !== active?.id) void run(workspace.switchDocument(id), messages.documentSwitched);
  };
  const trash = () => void run(workspace.remove(), messages.documentTrashed);
  const checkpoint = () => void run(workspace.checkpoint(), messages.versionSnapshotSaved);

  const commands: Command[] = [
    {
      label: syncScroll ? messages.disableScrollSync : messages.enableScrollSync,
      run: () => setSyncScroll((value) => !value),
    },
    { label: messages.newDocument, run: create, disabled: !ready || busy },
    {
      label: messages.newFromTemplateCommand,
      run: () => setTemplatesOpen(true),
      disabled: !ready || busy,
    },
    {
      label: messages.saveAsTemplateCommand,
      run: () => void saveAsTemplate(),
      disabled: !active || busy,
    },
    {
      label: messages.findAndReplaceCommand,
      shortcut: '⌘/Ctrl F',
      // After the command menu closes and hands focus back, so the find field keeps it.
      run: () =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => withSource(() => editor.current?.openFind(true))),
        ),
      disabled: !active,
    },
    { label: messages.presentCommand, run: () => setPresenting(true), disabled: !active },
    {
      label: messages.renameHeadingCommand,
      run: () => void askHeadingName(),
      disabled: !active || busy,
    },
    { label: messages.updateTocCommand, run: () => void updateToc(), disabled: !active || busy },
    {
      label: messages.findInAllDocumentsCommand,
      shortcut: '⌘/Ctrl ⇧ F',
      run: () => setFindAllOpen(true),
      disabled: !ready || busy,
    },
    {
      label: messages.saveCurrentDocument,
      shortcut: '⌘/Ctrl S',
      run: save,
      disabled: !active || busy,
    },
    { label: messages.openMarkdownFiles, run: openFiles, disabled: !ready || busy },
    {
      label: messages.importNotesCommand,
      run: () => importNotes(null),
      disabled: !ready || busy,
    },
    ...(files.supported
      ? [{ label: messages.saveToFile, run: saveToFile, disabled: !active || busy }]
      : []),
    ...(files.linked
      ? [{ label: messages.stopSyncingWithFile, run: () => void files.unlink() }]
      : []),
    { label: messages.exportCurrentMarkdown, run: download, disabled: !active },
    ...(hasLocalImages
      ? [{ label: messages.exportMarkdownWithImages, run: () => void exportZip() }]
      : []),
    { label: messages.exportAsHtml, run: () => void exportHtmlFile(), disabled: !active },
    { label: messages.exportAsPdf, run: () => void exportPdf(), disabled: !active },
    { label: messages.copyAsRichText, run: () => void copyRichText(), disabled: !active },
    { label: messages.copyMarkdown, run: () => void copyMarkdown(), disabled: !active },
    { label: messages.shareReadOnlyLink, run: () => setSharing(true), disabled: !active },
    {
      label: messages.backUpAllDocumentsAndHistory,
      run: () => void backup(),
      disabled: !ready || busy,
    },
    {
      label: messages.importWorkspaceBackup,
      run: () => backupInput.current?.click(),
      disabled: !ready || busy,
    },
    { label: messages.storageAndBackup, run: () => setStorageOpen(true), disabled: !ready },
    { label: messages.textSettingsCommand, run: () => setTextSettingsOpen(true) },
    { label: messages.documentMapCommand, run: () => setMapOpen(true), disabled: !ready },
    ...(syncOn
      ? [
          {
            label: messages.syncNowCommand,
            run: () => void sync.syncNow(),
            disabled: !ready || sync.state.status === 'syncing',
          },
        ]
      : []),
    { label: messages.saveVersionSnapshot, run: checkpoint, disabled: !active || busy },
    { label: messages.viewVersionHistory, run: () => setPanel('history'), disabled: !active },
    { label: messages.viewDocumentOutline, run: () => setPanel('outline') },
    {
      label: focus ? messages.exitFocusMode : messages.enterFocusMode,
      shortcut: messages.escToExit,
      run: () => setFocus((value) => !value),
    },
    {
      label: typewriter ? messages.disableTypewriterMode : messages.enableTypewriterMode,
      run: () => setTypewriter((value) => !value),
    },
    {
      label: spellcheck ? messages.disableSpellCheck : messages.enableSpellCheck,
      run: () => setSpellcheck((value) => !value),
    },
    {
      label: messages.setWordGoal,
      run: () => {
        setFocus(false);
        setGoalEditor(true);
      },
      disabled: !active,
    },
    ...(cursor.inTable && !busy
      ? [
          { label: messages.formatTable, shortcut: 'Tab', run: tableCommand(tableEdits.format) },
          {
            label: messages.insertTableRow,
            shortcut: 'Enter',
            run: tableCommand(tableEdits.addRow),
          },
          { label: messages.insertTableColumn, run: tableCommand(tableEdits.addColumn) },
          { label: messages.deleteTableRow, run: tableCommand(tableEdits.deleteRow) },
          { label: messages.deleteTableColumn, run: tableCommand(tableEdits.deleteColumn) },
        ]
      : []),
    {
      label: dark ? messages.switchToLightTheme : messages.switchToDarkTheme,
      run: () => setDark((value) => !value),
    },
  ];

  const reminder = ready && active ? backupReminder(backupState, documents) : null;
  const themeLabel = dark ? messages.switchToLightTheme : messages.switchToDarkTheme;
  const languageLabel = language === 'en' ? messages.switchToChinese : messages.switchToEnglish;
  // On narrow screens the toolbar collapses into this menu.
  const moreItems: MenuEntry[] = [
    ...(narrow
      ? ([
          {
            label: messages.documentOutline,
            icon: ListTree,
            checked: panel === 'outline',
            disabled: !active,
            run: () => togglePanel('outline'),
          },
          {
            label: messages.versionHistory,
            icon: History,
            checked: panel === 'history',
            disabled: !active,
            run: () => togglePanel('history'),
          },
          {
            label: focus ? messages.exitFocusMode : messages.enterFocusMode,
            icon: Focus,
            disabled: !active,
            run: () => setFocus((value) => !value),
          },
          { label: themeLabel, icon: dark ? Sun : Moon, run: () => setDark((value) => !value) },
          { label: messages.openCommandMenu, icon: CommandIcon, run: () => setMenu(true) },
          'separator',
        ] satisfies MenuEntry[])
      : []),
    {
      label: messages.newFromTemplateCommand,
      icon: LayoutTemplate,
      disabled: !ready || busy,
      run: () => setTemplatesOpen(true),
    },
    {
      label: messages.presentCommand,
      icon: Presentation,
      disabled: !active,
      run: () => setPresenting(true),
    },
    {
      label: messages.findInAllDocumentsCommand,
      icon: TextSearch,
      disabled: !ready || busy,
      run: () => setFindAllOpen(true),
    },
    {
      label: messages.openMarkdownFiles,
      icon: ArrowUpFromLine,
      disabled: !ready || busy,
      run: openFiles,
    },
    {
      label: messages.importNotesCommand,
      icon: FolderInput,
      disabled: !ready || busy,
      run: () => importNotes(null),
    },
    ...(files.supported
      ? ([
          {
            label: messages.saveToFile,
            icon: Save,
            disabled: !active || busy,
            run: saveToFile,
          },
        ] satisfies MenuEntry[])
      : []),
    ...(files.linked
      ? ([
          {
            label: messages.stopSyncingWithFile,
            icon: Unlink,
            run: () => void files.unlink(),
          },
        ] satisfies MenuEntry[])
      : []),
    {
      label: messages.backUpAllDocumentsAndHistory,
      icon: DatabaseBackup,
      disabled: !ready || busy,
      run: () => void backup(),
    },
    {
      label: messages.importWorkspaceBackup,
      icon: ArchiveRestore,
      disabled: !ready || busy,
      run: () => backupInput.current?.click(),
    },
    {
      label: messages.storageAndBackup,
      icon: HardDrive,
      disabled: !ready,
      run: () => setStorageOpen(true),
    },
    {
      label: messages.documentMapCommand,
      icon: Waypoints,
      disabled: !ready,
      run: () => setMapOpen(true),
    },
    'separator',
    {
      label: messages.textSettingsCommand,
      icon: Type,
      run: () => setTextSettingsOpen(true),
    },
    {
      label: messages.typewriterMode,
      icon: Keyboard,
      checked: typewriter,
      run: () => setTypewriter((value) => !value),
    },
    {
      label: messages.spellCheck,
      icon: SpellCheck,
      checked: spellcheck,
      run: () => setSpellcheck((value) => !value),
    },
    ...(narrow
      ? []
      : ([
          {
            label: messages.scrollSync,
            icon: ScrollText,
            checked: syncScroll,
            run: () => setSyncScroll((value) => !value),
          },
        ] satisfies MenuEntry[])),
    ...(installPrompt
      ? ([{ label: messages.installApp, icon: Download, run: install }] satisfies MenuEntry[])
      : []),
    {
      label: language === 'en' ? '中文' : 'English',
      ariaLabel: languageLabel,
      icon: Languages,
      run: toggleLanguage,
    },
    'separator',
    {
      label: messages.moveToTrash,
      icon: Trash2,
      danger: true,
      disabled: !active || busy,
      run: trash,
    },
  ];
  const statusText =
    status === 'saved'
      ? messages.allChangesSavedLocally
      : status === 'saving'
        ? messages.saving
        : status === 'error'
          ? messages.savingPaused
          : status === 'loading'
            ? messages.openingYourLibrary
            : messages.waitingToSave;
  const views: { id: Mode; label: string; icon: typeof PenLine }[] = [
    { id: 'edit', label: messages.edit, icon: PenLine },
    ...(narrow ? [] : [{ id: 'split' as const, label: messages.split, icon: Columns2 }]),
    { id: 'preview', label: messages.preview, icon: BookOpen },
  ];

  return (
    <div
      className={`app ${dark ? 'dark' : ''} ${focus ? 'focus-mode' : ''}${keyboard ? ' keyboard-open' : ''}`}
    >
      {sidebar && !focus && (
        <>
          {narrow && (
            <div
              className="sidebar-backdrop"
              aria-hidden="true"
              onClick={() => setSidebar(false)}
            />
          )}
          <DocumentSidebar
            documents={documents}
            active={active}
            busy={busy || !ready}
            onSelect={(id) => {
              if (narrow) setSidebar(false);
              openDocument(id);
            }}
            onCreate={create}
            onRestore={(doc) => void run(workspace.restore(doc), messages.documentRestored)}
            locale={language === 'zh' ? 'zh-CN' : 'en'}
            onOrganize={(ids, update) => void workspace.organize(ids, update)}
            onTrash={(ids) =>
              void run(
                workspace.removeMany(ids),
                ids.length === 1 ? messages.documentTrashed : messages.documentsTrashed(ids.length),
              )
            }
            onExport={(ids) => void exportDocuments(ids)}
            onCompare={(id) => setCompare({ kind: 'document', id })}
            syncBadge={syncBadge}
            onOpenStorage={() => setStorageOpen(true)}
            onClose={() => setSidebar(false)}
          />
        </>
      )}
      <main className="workspace">
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button"
              aria-label={sidebar ? messages.collapseSidebar : messages.expandSidebar}
              title={sidebar ? messages.collapseSidebar : messages.expandSidebar}
              aria-expanded={sidebar}
              onClick={() => setSidebar((value) => !value)}
            >
              <PanelLeft size={18} />
            </button>
            {active ? (
              <span className="title-field" data-value={active.name || messages.untitledMd}>
                <input
                  aria-label={messages.documentName}
                  value={active.name}
                  placeholder={messages.untitledMd}
                  disabled={locked}
                  spellCheck={false}
                  onChange={(event) => workspace.edit({ name: event.target.value })}
                  onFocus={() => (nameAtFocus.current = active.name)}
                  onBlur={() => offerRelink(active.id, active.name)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    const field = event.currentTarget;
                    editor.current?.focus();
                    // The editor is hidden in the phone preview: still finish the rename.
                    if (document.activeElement === field) field.blur();
                  }}
                  maxLength={120}
                />
              </span>
            ) : (
              <strong className="title-placeholder">{messages.writingSpace}</strong>
            )}
            <span
              className={`save-state is-${status}`}
              role="status"
              title={statusText}
              hidden={!active}
            >
              <span className="status-dot" aria-hidden="true" />
              <span className={status === 'saved' ? 'sr-only' : 'save-text'}>{statusText}</span>
            </span>
            {files.linked && (
              <button
                className={`file-link${files.inSync ? '' : ' is-behind'}`}
                title={
                  files.inSync
                    ? messages.linkedToFile(files.linked.name)
                    : messages.fileHasUnsavedChanges(files.linked.name)
                }
                aria-label={
                  files.inSync
                    ? messages.linkedToFile(files.linked.name)
                    : messages.fileHasUnsavedChanges(files.linked.name)
                }
                onClick={save}
              >
                <FileText size={13} aria-hidden="true" />
                <span className="file-link-name">{files.linked.name}</span>
              </button>
            )}
          </div>
          {active && (
            <div className="view-switch" role="group" aria-label={messages.editorView}>
              {views.map((item) => (
                <button
                  key={item.id}
                  aria-pressed={view === item.id}
                  aria-label={item.label}
                  title={item.label}
                  onClick={() => setMode(item.id)}
                >
                  <item.icon size={15} />
                  <span className="view-label">{item.label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="topbar-end">
            {!narrow && (
              <>
                <button
                  className="icon-button"
                  aria-label={messages.documentOutline}
                  title={messages.documentOutline}
                  aria-pressed={panel === 'outline'}
                  disabled={!active}
                  onClick={() => togglePanel('outline')}
                >
                  <ListTree size={17} />
                </button>
                <button
                  className="icon-button"
                  aria-label={messages.versionHistory}
                  title={messages.versionHistory}
                  aria-pressed={panel === 'history'}
                  disabled={!active}
                  onClick={() => togglePanel('history')}
                >
                  <History size={17} />
                </button>
                <button
                  className="icon-button"
                  aria-label={focus ? messages.exitFocusMode : messages.enterFocusMode}
                  title={`${focus ? messages.exitFocusMode : messages.enterFocusMode} · Esc`}
                  aria-pressed={focus}
                  disabled={!active}
                  onClick={() => setFocus(!focus)}
                >
                  <Focus size={17} />
                </button>
                <span className="topbar-divider" aria-hidden="true" />
                <button
                  className="icon-button"
                  aria-label={themeLabel}
                  title={themeLabel}
                  onClick={() => setDark(!dark)}
                >
                  {dark ? <Sun size={17} /> : <Moon size={17} />}
                </button>
                <button
                  className="icon-button"
                  title={messages.commandMenuCtrlK}
                  aria-label={messages.openCommandMenu}
                  onClick={() => setMenu(true)}
                >
                  <CommandIcon size={17} />
                </button>
              </>
            )}
            <button
              className="icon-button"
              aria-label={messages.shareReadOnlyLink}
              title={messages.shareReadOnlyLink}
              disabled={!active}
              onClick={() => setSharing(true)}
            >
              <Share2 size={17} />
            </button>
            <MenuButton
              label={messages.export}
              className="export-button"
              disabled={!active}
              icon={
                <>
                  <ArrowDownToLine size={15} />
                  <span className="export-label">{messages.export}</span>
                  <ChevronDown className="export-label" size={13} />
                </>
              }
              items={exportItems}
            />
            <MenuButton
              label={messages.moreActions}
              icon={<MoreHorizontal size={18} />}
              items={moreItems}
            />
          </div>
        </header>
        <input
          ref={fileInput}
          type="file"
          accept=".md,.markdown,.txt"
          multiple
          hidden
          onChange={(event) => {
            void files.openEntries(Array.from(event.target.files ?? [], (file) => ({ file })));
            event.target.value = '';
          }}
        />
        <input
          ref={backupInput}
          type="file"
          accept=".json"
          hidden
          onChange={(event) => {
            void importFile(event.target.files?.[0], true);
            event.target.value = '';
          }}
        />
        {error && (
          <div className="error-banner" role="alert">
            {error}
            <div className="error-actions">
              {conflict ? (
                <>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(messages.confirmReload))
                        void run(workspace.reloadRemote(), messages.latestVersionLoaded);
                    }}
                  >
                    {messages.loadLatestVersion}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void run(workspace.saveCopy(), messages.conflictCopySaved)}
                  >
                    {messages.saveACopy}
                  </button>
                </>
              ) : (
                <button disabled={busy} onClick={workspace.retry}>
                  {messages.retrySaveLoad}
                </button>
              )}
              {active && <button onClick={download}>{messages.exportCurrentContent}</button>}
            </div>
          </div>
        )}
        {active ? (
          <>
            <div className="writing-area">
              <div
                ref={shell}
                className={`editor-shell mode-${view}`}
                style={{ '--editor-width': `${ratio}%` } as CSSProperties}
              >
                <div className="editor-column" hidden={view === 'preview'}>
                  <MarkdownEditor
                    key={active.id}
                    ref={editor}
                    onScrollLine={editorScroll}
                    uploadImage={addImage}
                    maxImageBytes={shrinkImages ? MAX_SHRINKABLE_BYTES : undefined}
                    extensions={editorExtensions}
                    value={active.content}
                    onChange={(content) => workspace.edit({ content })}
                    dark={dark}
                    disabled={locked}
                    locale={language}
                  />
                </div>
                {view === 'split' && (
                  <PaneSplitter container={shell} ratio={ratio} onChange={setRatio} />
                )}
                <section
                  className="preview-column"
                  hidden={view === 'edit'}
                  aria-label={messages.previewArea}
                >
                  <div
                    className="preview-scroll"
                    ref={previewContainer}
                    onScroll={previewScroll}
                    onClick={followLink}
                    onDoubleClick={revealSource}
                  >
                    <DeferredPreview
                      value={linkedPreview}
                      onHeadings={receiveHeadings}
                      locale={language}
                      resolveImage={resolveAsset}
                      onToggleTask={toggleTask}
                    />
                  </div>
                </section>
              </div>
              {!focus && panel && (
                <aside className="detail-panel">
                  <button
                    className="panel-close icon-button"
                    aria-label={messages.closeDetailsPanel}
                    onClick={() => setPanel(null)}
                  >
                    <X size={14} />
                  </button>
                  {panel === 'outline' ? (
                    <Suspense fallback={null}>
                      <Outline
                        headings={headings}
                        activeId={activeHeading}
                        onJump={jump}
                        onMove={moveOutlineSection}
                        onRename={(index) => void askHeadingName(index)}
                        renamed={renamedHeading}
                      />
                    </Suspense>
                  ) : (
                    <HistoryPanel
                      document={active}
                      busy={busy}
                      dateLocale={language === 'zh' ? 'zh-CN' : 'en'}
                      onCheckpoint={checkpoint}
                      onRestore={(id) =>
                        void run(workspace.restoreVersion(id), messages.versionRestored)
                      }
                      onCompare={(id) => setCompare({ kind: 'version', id })}
                    />
                  )}
                </aside>
              )}
            </div>
            <StatusBar
              // Counted from the preview text, which lags behind typing in long documents.
              content={preview}
              selection={cursor.selection}
              goal={goals[active.id] ?? null}
              onGoal={setGoal}
              editing={goalEditor}
              onEditing={setGoalEditor}
              backlinks={backlinks}
              onOpen={openDocument}
            />
          </>
        ) : (
          <div className="empty-workspace">
            <BookOpen size={36} />
            <h1>
              {status === 'loading'
                ? messages.openingYourLibrary
                : messages.aBlankPageForYourNextIdea}
            </h1>
            <p>
              {status === 'loading'
                ? messages.loadingLocalDocumentsAndMigratingAnyPrevious
                : messages.createADocumentOrRestoreOneFrom}
            </p>
            <div className="empty-actions">
              <button className="export-button" disabled={!ready || busy} onClick={() => create()}>
                <Plus size={16} />
                {messages.newDocument}
              </button>
              <button
                className="text-button"
                disabled={!ready || busy}
                onClick={() => setTemplatesOpen(true)}
              >
                <LayoutTemplate size={16} />
                {messages.startFromTemplate}
              </button>
              <button
                className="text-button"
                disabled={!ready || busy}
                onClick={() => importNotes(null)}
              >
                <FolderInput size={16} />
                {messages.importNotesCommand}
              </button>
            </div>
          </div>
        )}
        {update && (
          <div className="update-banner" role="status">
            {messages.newVersionAvailable}
            <button className="text-button" onClick={() => setUpdate(null)}>
              {messages.later}
            </button>
            <button className="export-button" onClick={applyUpdate}>
              {messages.reloadToUpdate}
            </button>
          </div>
        )}
        {!update && conflictPair && (
          <div className="update-banner" role="status">
            {messages.syncConflictBanner(conflictPair.theirs.name)}
            <button className="text-button" onClick={() => setSyncConflict(null)}>
              {messages.later}
            </button>
            <button
              className="export-button"
              onClick={() => {
                // Open the version under the original name and compare it with this device's copy.
                openDocument(conflictPair.theirs.id);
                setCompare({ kind: 'document', id: conflictPair.mine.id });
                setSyncConflict(null);
              }}
            >
              {messages.compareAction}
            </button>
          </div>
        )}
        {!update && !conflictPair && relinkOffer && (
          <div className="update-banner" role="status">
            {messages.relinkOffer(relinkOffer.links, relinkOffer.documents, relinkOffer.from)}
            <button className="text-button" onClick={() => setRelinkOffer(null)}>
              {messages.keepLinks}
            </button>
            <button className="export-button" disabled={busy} onClick={() => void relink()}>
              {messages.updateLinks}
            </button>
          </div>
        )}
        {!update && !conflictPair && !relinkOffer && reminder && (
          <div className="update-banner backup-reminder" role="status">
            {reminder.never
              ? messages.backupReminderNever
              : messages.backupReminderDays(reminder.days)}
            <button
              className="text-button"
              onClick={() => updateBackupState({ snoozedUntil: Date.now() + SNOOZE })}
            >
              {messages.later}
            </button>
            <button className="export-button" disabled={busy} onClick={() => void backup()}>
              {messages.backUpNow}
            </button>
          </div>
        )}
        {dragging && (
          <div className="drop-overlay" aria-hidden="true">
            <ArrowUpFromLine size={28} />
            {messages.dropToOpen}
          </div>
        )}
        <div
          className={notice ? 'workspace-notice visible' : 'workspace-notice'}
          role="status"
          aria-live="polite"
        >
          {notice?.text}
        </div>
      </main>
      {compareMounted && active && compareView && (
        <Suspense fallback={null}>
          <CompareDialog
            open={compare !== null}
            title={compareView.title}
            otherLabel={compareView.otherLabel}
            other={compareView.other}
            current={active.content}
            busy={busy}
            actions={compareView.actions}
            onApply={(content) => {
              editor.current?.reconcile(content);
              workspace.edit({ content });
              notify(messages.compareChangeApplied);
            }}
            onClose={() => setCompare(null)}
          />
        </Suspense>
      )}
      {headingRenameMounted && (
        <Suspense fallback={null}>
          <RenameHeadingDialog
            request={headingRename}
            onRename={renameHeadingTo}
            onClose={() => setHeadingRename(null)}
          />
        </Suspense>
      )}
      {findAllMounted && (
        <Suspense fallback={null}>
          <FindReplaceDialog
            open={findAllOpen}
            documents={documents.map((doc) => (doc.id === active?.id ? active : doc))}
            onOpenLine={(id, line) => void openAtLine(id, line)}
            onReplace={replaceEverywhere}
            onClose={() => setFindAllOpen(false)}
          />
        </Suspense>
      )}
      {presentMounted && (
        <Suspense fallback={null}>
          <PresentationView
            open={presenting && !!active}
            markdown={presenting ? linkDocuments(preview, documents) : ''}
            title={active?.name.replace(/\.md$/i, '') ?? ''}
            locale={language}
            resolveImage={resolveAsset}
            onClose={() => setPresenting(false)}
          />
        </Suspense>
      )}
      {templatesMounted && (
        <Suspense fallback={null}>
          <TemplateDialog
            open={templatesOpen}
            locale={language}
            documents={documents.map((doc) => (doc.id === active?.id ? active : doc))}
            resolveImage={resolveAsset}
            onCreate={createFromTemplate}
            onClose={() => setTemplatesOpen(false)}
          />
        </Suspense>
      )}
      {importMounted && (
        <Suspense fallback={null}>
          <ImportDialog
            open={importOpen}
            source={importSource}
            locale={language}
            existing={() =>
              documents.filter((doc) => doc.deletedAt === null).map((doc) => doc.name)
            }
            storeImage={(image) => storeImage(image).then(({ path }) => path)}
            onImport={importDocuments}
            onClose={() => setImportOpen(false)}
          />
        </Suspense>
      )}
      {mapMounted && (
        <Suspense fallback={null}>
          <GraphDialog
            open={mapOpen}
            documents={documents.map((doc) => (doc.id === active?.id ? active : doc))}
            activeId={active?.id ?? null}
            onOpenDocument={openDocument}
            onClose={() => setMapOpen(false)}
          />
        </Suspense>
      )}
      {textSettingsMounted && (
        <Suspense fallback={null}>
          <TextSettingsDialog
            open={textSettingsOpen}
            settings={textSettings}
            onChange={setTextSettings}
            onClose={() => setTextSettingsOpen(false)}
          />
        </Suspense>
      )}
      {storageMounted && (
        <Suspense fallback={null}>
          <StorageDialog
            open={storageOpen}
            documentCount={documents.filter((doc) => doc.deletedAt === null).length}
            lastBackupAt={backupState.lastBackupAt}
            locale={language}
            busy={busy || !ready}
            onBackup={() => void backup()}
            onRestore={() => {
              setStorageOpen(false);
              backupInput.current?.click();
            }}
            onClose={() => setStorageOpen(false)}
            shrinkImages={shrinkImages}
            onShrinkImages={setShrinkImages}
            sync={
              sync.state.status === 'unavailable'
                ? undefined
                : {
                    state: sync.state,
                    onConnect: () => void sync.connect(),
                    onSyncNow: () => void sync.syncNow(),
                    onDisconnect: () => void sync.disconnect(),
                  }
            }
          />
        </Suspense>
      )}
      {menuMounted && (
        <Suspense fallback={null}>
          <CommandMenu
            open={menu}
            onClose={() => setMenu(false)}
            commands={commands}
            documents={documents}
            activeId={active?.id ?? null}
            onOpenDocument={openDocument}
          />
        </Suspense>
      )}
      {active && shareMounted && (
        <Suspense fallback={null}>
          <ShareDialog
            open={sharing}
            name={active.name}
            content={active.content}
            onClose={() => setSharing(false)}
          />
        </Suspense>
      )}
      {incoming && (
        <Suspense fallback={null}>
          <SharedView
            share={incoming}
            locale={language}
            busy={busy || !ready}
            onSave={(document: SharedDocument) =>
              void workspace.create(document).then((created) => {
                if (!created) return;
                closeShared();
                notify(messages.sharedCopySaved);
              })
            }
            onClose={closeShared}
          />
        </Suspense>
      )}
    </div>
  );
}
