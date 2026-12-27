import { messages } from '../i18n';
import { initialDraft, isLegacyWelcomeDraft, parseDraft } from './draft';
import { parseBackupAssets } from './assets';
import type { BackupAsset } from './assets';
import { normalizeTags } from './library';
import { normalizeFolder } from './folders';
import type { LocalChange, SyncLink } from './sync/engine';

export interface Snapshot {
  id: string;
  name: string;
  content: string;
  createdAt: number;
}
export interface DocumentRecord {
  id: string;
  name: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  revision: number;
  snapshots: Snapshot[];
  /** Added in the library update; absent on older records. */
  tags?: string[];
  pinned?: boolean;
  /** Folder path such as `Work/Q3`; absent at the top level. */
  folder?: string;
  /** The Dropbox file this document was last in step with, when sync is on. */
  sync?: SyncLink;
}
export type DocumentMeta = Pick<DocumentRecord, 'tags' | 'pinned' | 'folder'>;
export type DocumentInput = Pick<DocumentRecord, 'name' | 'content' | 'folder' | 'tags'>;
export class ConflictError extends Error {
  constructor() {
    super(messages.documentConflict);
  }
}
export const ENGLISH_WELCOME_MIGRATION_KEY = 'english-welcome-v1';

export function newDocument({ folder, tags, ...input }: DocumentInput): DocumentRecord {
  const now = Date.now();
  const path = normalizeFolder(folder);
  return {
    ...input,
    ...(path && { folder: path }),
    ...(tags?.length && { tags: normalizeTags(tags) }),
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    revision: 1,
    snapshots: [],
  };
}
export function snapshotOf(doc: DocumentRecord): Snapshot {
  return { id: crypto.randomUUID(), name: doc.name, content: doc.content, createdAt: Date.now() };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function completed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error(messages.transactionCancelled));
    tx.onerror = () => reject(tx.error ?? new Error(messages.couldNotWriteToStorage));
  });
}
export async function openRepository(name = 'markedit-workspace'): Promise<DocumentRepository> {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('documents', { keyPath: 'id' });
    req.result.createObjectStore('meta');
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(messages.databaseBlocked));
  });
  db.onversionchange = () => db.close();
  return new DocumentRepository(db);
}
export class DocumentRepository {
  constructor(private db: IDBDatabase) {}
  close() {
    this.db.close();
  }

  // Read, compare revision, and write within one transaction: separate tabs cannot win the same revision.
  private async transact<T>(
    mode: IDBTransactionMode,
    run: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const tx = this.db.transaction(['documents', 'meta'], mode);
    const done = completed(tx);
    try {
      const result = await run(tx);
      await done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already completed or aborted. */
      }
      await done.catch(() => undefined);
      throw error;
    }
  }
  async initialize(readLegacy: () => string | null) {
    return this.transact('readwrite', async (tx) => {
      const meta = tx.objectStore('meta');
      if (await request(meta.get('initialized'))) {
        if (!(await request(meta.get(ENGLISH_WELCOME_MIGRATION_KEY)))) {
          const store = tx.objectStore('documents');
          const docs = await request<DocumentRecord[]>(store.getAll());
          const welcome = docs
            .filter(
              (doc) =>
                doc.deletedAt === null &&
                doc.revision === 1 &&
                doc.createdAt === doc.updatedAt &&
                Array.isArray(doc.snapshots) &&
                doc.snapshots.length === 0 &&
                isLegacyWelcomeDraft(doc),
            )
            .sort((a, b) => a.createdAt - b.createdAt)[0];
          if (welcome) {
            await request(
              store.put({
                ...welcome,
                name: initialDraft.name,
                content: initialDraft.content,
                revision: welcome.revision + 1,
                updatedAt: Date.now(),
              }),
            );
          }
          await request(meta.put(true, ENGLISH_WELCOME_MIGRATION_KEY));
        }
        return;
      }
      // Only consult localStorage on first initialization. Parsing failure leaves the database untouched.
      const raw = readLegacy();
      const restored = raw === null ? initialDraft : parseDraft(raw);
      const draft = isLegacyWelcomeDraft(restored) ? initialDraft : restored;
      await request(tx.objectStore('documents').add(newDocument(draft)));
      await request(meta.put(true, 'initialized'));
      await request(meta.put(true, ENGLISH_WELCOME_MIGRATION_KEY));
    });
  }
  async list(): Promise<DocumentRecord[]> {
    return this.transact('readonly', async (tx) => {
      const docs = await request<DocumentRecord[]>(tx.objectStore('documents').getAll());
      return docs.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    });
  }
  async get(id: string): Promise<DocumentRecord | undefined> {
    return this.transact('readonly', (tx) => request(tx.objectStore('documents').get(id)));
  }
  async create(input: DocumentInput) {
    const doc = newDocument(input);
    await this.transact('readwrite', async (tx) => {
      await request(tx.objectStore('documents').add(doc));
    });
    return doc;
  }
  /** `touch: false` keeps `updatedAt`, for changes that are not edits (tags, pins). */
  async change(
    id: string,
    revision: number,
    update: (current: DocumentRecord) => DocumentRecord,
    touch = true,
  ) {
    return this.transact('readwrite', async (tx) => {
      const store = tx.objectStore('documents');
      const current: DocumentRecord | undefined = await request(store.get(id));
      if (!current || current.revision !== revision) throw new ConflictError();
      const next = {
        ...update(current),
        id,
        revision: revision + 1,
        updatedAt: touch ? Date.now() : current.updatedAt,
      };
      await request(store.put(next));
      return next;
    });
  }
  async save(doc: DocumentRecord) {
    return this.change(doc.id, doc.revision, (current) => {
      if (current.deletedAt !== null) throw new ConflictError();
      const last = current.snapshots.at(-1);
      const preserve = !last || Date.now() - last.createdAt >= 30_000;
      return {
        ...current,
        name: doc.name,
        content: doc.content,
        snapshots: preserve
          ? [...current.snapshots, snapshotOf(current)].slice(-30)
          : current.snapshots,
      };
    });
  }
  async checkpoint(doc: DocumentRecord) {
    return this.change(doc.id, doc.revision, (current) => ({
      ...current,
      snapshots: [...current.snapshots, snapshotOf(current)].slice(-30),
    }));
  }
  async restoreVersion(doc: DocumentRecord, snapshotId: string) {
    return this.change(doc.id, doc.revision, (current) => {
      if (current.deletedAt !== null) throw new ConflictError();
      const snapshot = current.snapshots.find((entry) => entry.id === snapshotId);
      if (!snapshot) throw new Error(messages.snapshotMissing);
      return {
        ...current,
        name: snapshot.name,
        content: snapshot.content,
        snapshots: [...current.snapshots, snapshotOf(current)].slice(-30),
      };
    });
  }
  /** Changes tags or pinning without counting as an edit. */
  async setMeta(doc: DocumentRecord, meta: DocumentMeta) {
    return this.change(
      doc.id,
      doc.revision,
      (current) => ({
        ...current,
        ...(meta.tags !== undefined && { tags: normalizeTags(meta.tags) }),
        ...(meta.pinned !== undefined && { pinned: meta.pinned }),
        ...(meta.folder !== undefined && { folder: normalizeFolder(meta.folder) || undefined }),
      }),
      false,
    );
  }
  async setDeleted(doc: DocumentRecord, deleted: boolean) {
    return this.change(doc.id, doc.revision, (current) => ({
      ...current,
      deletedAt: deleted ? Date.now() : null,
    }));
  }
  /**
   * Applies the local side of a sync pass in one transaction. Changes that depend
   * on a revision are skipped if the document was edited meanwhile.
   */
  async applySync(changes: LocalChange[]) {
    await this.transact('readwrite', async (tx) => {
      const store = tx.objectStore('documents');
      for (const change of changes) {
        if (change.kind === 'create') {
          await request(
            store.add({
              ...newDocument({ name: change.name, content: change.content, folder: change.folder }),
              sync: change.sync,
            }),
          );
          continue;
        }
        const current: DocumentRecord | undefined = await request(store.get(change.id));
        if (!current) continue;
        const unchanged = current.revision === change.revision;
        let next: DocumentRecord | null = null;
        if (change.kind === 'link') {
          next = { ...current, sync: change.sync ?? undefined };
          if (!change.sync) delete next.sync;
          if (change.name && unchanged && change.name !== current.name)
            next = { ...next, name: change.name, revision: current.revision + 1 };
          if (change.folder !== undefined && unchanged)
            next = withFolder(next, change.folder, current.revision);
        } else if (change.kind === 'pull' && unchanged) {
          next = {
            ...current,
            name: change.name,
            content: change.content,
            sync: change.sync,
            revision: current.revision + 1,
            updatedAt: Date.now(),
            // The replaced text stays in version history.
            snapshots: [...current.snapshots, snapshotOf(current)].slice(-30),
          };
          if (change.folder !== undefined) next = withFolder(next, change.folder, current.revision);
        } else if (change.kind === 'trash' && unchanged) {
          next = { ...current, deletedAt: Date.now(), revision: current.revision + 1 };
          delete next.sync;
        }
        if (next) await request(store.put(next));
      }
    });
  }
  /** Forgets every Dropbox link, so the next connection pairs documents afresh. */
  async unlinkAll() {
    await this.transact('readwrite', async (tx) => {
      const store = tx.objectStore('documents');
      for (const doc of await request<DocumentRecord[]>(store.getAll())) {
        if (!doc.sync) continue;
        const { sync: _sync, ...rest } = doc;
        await request(store.put(rest));
      }
    });
  }
  async importBackup(raw: string) {
    const entries = parseBackup(raw);
    const imported = entries.map((entry) => ({ ...entry, id: crypto.randomUUID(), revision: 1 }));
    await this.transact('readwrite', async (tx) => {
      for (const doc of imported) await request(tx.objectStore('documents').add(doc));
    });
    return imported;
  }
}

/** Sets a document's folder from Dropbox ('' is the top level), counting it as one change. */
function withFolder(doc: DocumentRecord, folder: string, revision: number): DocumentRecord {
  const path = normalizeFolder(folder);
  if (path === (doc.folder ?? '')) return doc;
  const { folder: _folder, ...rest } = doc;
  return { ...rest, ...(path && { folder: path }), revision: revision + 1 };
}

/** Version 2 adds `assets`: locally stored images referenced by the documents. */
export function exportBackup(documents: DocumentRecord[], assets: BackupAsset[] = []) {
  return JSON.stringify(
    {
      format: 'markedit-backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      // Sync links describe this browser's Dropbox connection, not the documents.
      documents: documents.map(({ sync: _sync, ...doc }) => doc),
      assets,
    },
    null,
    2,
  );
}
/** Reads the images stored in a backup. Version 1 backups have none. */
export function parseBackupImages(raw: string): BackupAsset[] {
  try {
    return parseBackupAssets((JSON.parse(raw) as { assets?: unknown }).assets);
  } catch {
    throw new Error(messages.invalidBackup);
  }
}
export function parseBackup(raw: string): DocumentRecord[] {
  const data: unknown = JSON.parse(raw);
  const object = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object';
  const time = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const text = (value: unknown): value is string => typeof value === 'string';
  if (
    !object(data) ||
    data.format !== 'markedit-backup' ||
    (data.version !== 1 && data.version !== 2) ||
    !Array.isArray(data.documents) ||
    data.documents.length > 1000
  )
    throw new Error(messages.invalidBackup);
  return data.documents.map((entry: unknown) => {
    if (
      !object(entry) ||
      !text(entry.name) ||
      !text(entry.content) ||
      !time(entry.createdAt) ||
      !time(entry.updatedAt) ||
      !(entry.deletedAt === null || time(entry.deletedAt)) ||
      !Array.isArray(entry.snapshots) ||
      entry.snapshots.length > 30
    )
      throw new Error(messages.invalidBackupDocument);
    const snapshots = entry.snapshots.map((snapshot: unknown): Snapshot => {
      if (
        !object(snapshot) ||
        !text(snapshot.name) ||
        !text(snapshot.content) ||
        !time(snapshot.createdAt)
      )
        throw new Error(messages.invalidVersionDataInBackup);
      return {
        id: crypto.randomUUID(),
        name: snapshot.name,
        content: snapshot.content,
        createdAt: snapshot.createdAt,
      };
    });
    return {
      id: crypto.randomUUID(),
      name: entry.name,
      content: entry.content,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      deletedAt: entry.deletedAt,
      revision: 1,
      snapshots,
      ...(Array.isArray(entry.tags) && { tags: normalizeTags(entry.tags) }),
      ...(entry.pinned === true && { pinned: true }),
      ...(normalizeFolder(entry.folder) && { folder: normalizeFolder(entry.folder) }),
    };
  });
}
