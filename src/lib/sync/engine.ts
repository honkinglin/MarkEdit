/**
 * One sync pass between the local library and a Dropbox app folder.
 *
 * Each synced document remembers the Dropbox file it belongs to (`SyncLink`):
 * the file id, its path and revision when they last matched, and a hash of the
 * text at that moment. Comparing both sides against that record tells which
 * side changed. When both did, both versions are kept; nothing is overwritten
 * without a copy (pulled text replaces local text only with a snapshot kept).
 *
 * Network work happens first; local changes are collected and applied at the
 * end in one step, guarded by each document's revision so edits made while the
 * pass ran are never lost (they are simply synced next time).
 */
import { assetPaths, assetType } from '../assets';
import { normalizeFolder } from '../folders';
import type { DropboxClient, RemoteFile } from './dropbox';

export interface SyncLink {
  fileId: string;
  path: string;
  rev: string;
  /** Hash of the text that matched the Dropbox file. */
  hash: string;
}

export interface SyncDocument {
  id: string;
  name: string;
  content: string;
  revision: number;
  deletedAt: number | null;
  /** Never edited since it was created (e.g. the welcome document). */
  pristine: boolean;
  /** Folder path such as `Work/Q3`, mapped to the same Dropbox folders; '' at the top. */
  folder?: string;
  sync?: SyncLink;
}

export type LocalChange =
  /** Records the Dropbox file (or `null` to forget it); renames only if `revision` still matches. */
  | {
      kind: 'link';
      id: string;
      revision: number;
      sync: SyncLink | null;
      name?: string;
      folder?: string;
    }
  /** Replaces text from Dropbox, if the document is still at `revision`. */
  | {
      kind: 'pull';
      id: string;
      revision: number;
      name: string;
      content: string;
      sync: SyncLink;
      folder?: string;
    }
  | { kind: 'create'; name: string; content: string; sync: SyncLink; folder?: string }
  /** The Dropbox file was deleted: move the document to the trash if still at `revision`. */
  | { kind: 'trash'; id: string; revision: number };

export interface LocalLibrary {
  list(): Promise<SyncDocument[]>;
  apply(changes: LocalChange[]): Promise<void>;
}

export interface AssetStore {
  get(path: string): Promise<{ type: string; data: ArrayBuffer } | undefined>;
  put(path: string, type: string, data: ArrayBuffer): Promise<void>;
}

export interface SyncReport {
  uploaded: number;
  downloaded: number;
  /** Names of documents kept twice because both sides changed. */
  conflicts: string[];
  /** For each conflict: this device's copy (a document id) and the other version (a Dropbox file id). */
  conflictPairs: { id: string; fileId: string }[];
  removedRemote: number;
  trashedLocal: number;
}

/** Thrown instead of trashing many documents whose files vanished at once. */
export class SyncPausedError extends Error {
  constructor(readonly missing: number) {
    super(`${missing} synced files are missing from Dropbox`);
  }
}

type Client = Pick<DropboxClient, 'listFiles' | 'download' | 'upload' | 'move' | 'remove'>;

/** A fast 53-bit string hash; enough to notice that text changed. */
export function textHash(text: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ char, 2654435761);
    h2 = Math.imul(h2 ^ char, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The file name a document is stored under: safe characters and a Markdown extension. */
export function fileName(name: string) {
  let base = name
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/, '');
  if (!base) base = 'Untitled';
  return /\.(md|markdown)$/i.test(base) ? base : `${base}.md`;
}

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);
/** The folder of a Dropbox path, without slashes at either end ('' at the top). */
const folderOfPath = (path: string) => path.slice(1, Math.max(0, path.lastIndexOf('/')));
/** Where a document belongs in Dropbox. */
export function pathFor(doc: Pick<SyncDocument, 'name' | 'folder'>) {
  const folder = normalizeFolder(doc.folder);
  return `/${folder ? `${folder}/` : ''}${fileName(doc.name)}`;
}
/** Dropbox paths ignore case. */
const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isAsset = (file: RemoteFile) => /^\/assets\/[^/]+$/i.test(file.path);
const isDocument = (file: RemoteFile) =>
  /\.(md|markdown)$/i.test(file.name) && !file.name.startsWith('.') && !isAsset(file);

const encoder = new TextEncoder();
const decode = (data: ArrayBuffer) => new TextDecoder().decode(data).replace(/^﻿/, '');
const link = (file: RemoteFile, content: string): SyncLink => ({
  fileId: file.id,
  path: file.path,
  rev: file.rev,
  hash: textHash(content),
});
/** Keeps the document's own name when it already maps to the file name. */
const nameFor = (local: string, remote: string) => (fileName(local) === remote ? local : remote);

export async function syncOnce(
  client: Client,
  library: LocalLibrary,
  assets: AssetStore,
): Promise<SyncReport> {
  const report: SyncReport = {
    uploaded: 0,
    downloaded: 0,
    conflicts: [],
    conflictPairs: [],
    removedRemote: 0,
    trashedLocal: 0,
  };
  const files = await client.listFiles();
  const remoteDocs = files.filter(isDocument);
  const byId = new Map(remoteDocs.map((file) => [file.id, file]));
  const docs = await library.list();
  const changes: LocalChange[] = [];
  const claimed = new Set<string>();

  // If many synced files vanished at once (an emptied folder, another account),
  // stop rather than move that many documents to the trash.
  const linked = docs.filter((doc) => doc.sync && doc.deletedAt === null);
  const missing = linked.filter((doc) => !byId.has(doc.sync!.fileId)).length;
  if (missing > 5 && missing > linked.length / 2) throw new SyncPausedError(missing);
  const download = async (file: RemoteFile) => {
    report.downloaded += 1;
    return decode(await client.download(file.id));
  };
  const upload = async (path: string, content: string, mode: Parameters<Client['upload']>[2]) => {
    report.uploaded += 1;
    return client.upload(path, encoder.encode(content), mode);
  };
  /** Adds the other version of a document that keeps its own text, and reports the pair. */
  const keepBoth = (doc: SyncDocument, file: RemoteFile, theirs: string) => {
    changes.push({
      kind: 'create',
      name: file.name,
      content: theirs,
      sync: link(file, theirs),
      folder: folderOfPath(file.path),
    });
    report.conflicts.push(doc.name);
    report.conflictPairs.push({ id: doc.id, fileId: file.id });
  };

  for (const doc of docs) {
    if (!doc.sync) continue;
    const remote = byId.get(doc.sync.fileId);
    if (remote) claimed.add(remote.id);

    if (doc.deletedAt !== null) {
      if (remote && remote.rev === doc.sync.rev) {
        await client.remove(remote.id);
        report.removedRemote += 1;
      } else if (remote) {
        // Changed elsewhere after it was trashed here: keep that version as a document.
        claimed.delete(remote.id);
      }
      changes.push({ kind: 'link', id: doc.id, revision: doc.revision, sync: null });
      continue;
    }

    const localChanged = textHash(doc.content) !== doc.sync.hash;
    // Renamed or moved to another folder here.
    const localRenamed =
      fileName(doc.name) !== basename(doc.sync.path) ||
      !samePath(normalizeFolder(doc.folder), normalizeFolder(folderOfPath(doc.sync.path)));

    if (!remote) {
      if (localChanged || localRenamed) {
        const file = await upload(pathFor(doc), doc.content, { kind: 'add' });
        changes.push({
          kind: 'link',
          id: doc.id,
          revision: doc.revision,
          sync: link(file, doc.content),
          name: nameFor(doc.name, file.name),
        });
      } else {
        changes.push({ kind: 'trash', id: doc.id, revision: doc.revision });
        report.trashedLocal += 1;
      }
      continue;
    }

    const remoteChanged = remote.rev !== doc.sync.rev;
    if (!localChanged && !localRenamed) {
      if (remoteChanged) {
        const content = await download(remote);
        changes.push({
          kind: 'pull',
          id: doc.id,
          revision: doc.revision,
          name: nameFor(doc.name, remote.name),
          content,
          sync: link(remote, content),
          folder: folderOfPath(remote.path),
        });
      } else if (remote.path !== doc.sync.path) {
        // Renamed or moved in Dropbox.
        changes.push({
          kind: 'link',
          id: doc.id,
          revision: doc.revision,
          sync: { ...doc.sync, path: remote.path },
          name: nameFor(doc.name, remote.name),
          folder: folderOfPath(remote.path),
        });
      }
      continue;
    }

    if (!remoteChanged) {
      let current = remote;
      let latest: RemoteFile | undefined;
      if (localRenamed) current = await client.move(remote.id, pathFor(doc));
      if (localChanged)
        current = await upload(current.path, doc.content, { kind: 'update', rev: current.rev });
      // Another device saved after the files were listed, so Dropbox kept ours as a separate copy.
      if (current.id !== remote.id)
        latest = (await client.listFiles()).find((file) => file.id === remote.id);
      changes.push({
        kind: 'link',
        id: doc.id,
        revision: doc.revision,
        sync: link(current, doc.content),
        name: nameFor(doc.name, current.name),
      });
      if (latest) keepBoth(doc, latest, await download(latest));
      continue;
    }

    // Both sides changed.
    const theirs = await download(remote);
    if (theirs === doc.content && !localRenamed) {
      changes.push({
        kind: 'link',
        id: doc.id,
        revision: doc.revision,
        sync: link(remote, theirs),
      });
      continue;
    }
    // Uploading against the old revision makes Dropbox keep ours as a separate copy.
    const mine = localRenamed
      ? await upload(pathFor(doc), doc.content, { kind: 'add' })
      : await upload(remote.path, doc.content, { kind: 'update', rev: doc.sync.rev });
    changes.push({
      kind: 'link',
      id: doc.id,
      revision: doc.revision,
      sync: link(mine, doc.content),
      name: nameFor(doc.name, mine.name),
    });
    keepBoth(doc, remote, theirs);
  }

  // Documents that were never synced.
  const unclaimed = () => remoteDocs.filter((file) => !claimed.has(file.id));
  for (const doc of docs) {
    if (doc.sync || doc.deletedAt !== null) continue;
    const target = pathFor(doc);
    const twin = unclaimed().find((file) => samePath(file.path, target));
    if (twin) {
      const theirs = await download(twin);
      if (theirs === doc.content || doc.pristine) {
        // Same text, or an untouched document (like the welcome page on a new device): use theirs.
        claimed.add(twin.id);
        changes.push(
          theirs === doc.content
            ? {
                kind: 'link',
                id: doc.id,
                revision: doc.revision,
                sync: link(twin, theirs),
                name: nameFor(doc.name, twin.name),
              }
            : {
                kind: 'pull',
                id: doc.id,
                revision: doc.revision,
                name: nameFor(doc.name, twin.name),
                content: theirs,
                sync: link(twin, theirs),
              },
        );
        continue;
      }
      claimed.add(twin.id);
      changes.push({
        kind: 'create',
        name: twin.name,
        content: theirs,
        sync: link(twin, theirs),
        folder: folderOfPath(twin.path),
      });
    }
    const file = await upload(target, doc.content, { kind: 'add' });
    changes.push({
      kind: 'link',
      id: doc.id,
      revision: doc.revision,
      sync: link(file, doc.content),
      name: nameFor(doc.name, file.name),
    });
  }

  // Files that are new in Dropbox.
  for (const file of unclaimed()) {
    const content = await download(file);
    changes.push({
      kind: 'create',
      name: file.name,
      content,
      sync: link(file, content),
      folder: folderOfPath(file.path),
    });
  }

  // Images referenced by synced documents live in /assets, next to the Markdown.
  const remoteAssets = new Set(
    files.filter(isAsset).map((file) => file.path.slice(1).toLowerCase()),
  );
  const texts = [
    ...docs.filter((doc) => doc.deletedAt === null).map((doc) => doc.content),
    ...changes.flatMap((change) => ('content' in change ? [change.content] : [])),
  ];
  for (const path of assetPaths(...texts)) {
    const local = await assets.get(path);
    const remote = remoteAssets.has(path.toLowerCase());
    if (local && !remote) {
      await client.upload(`/${path}`, local.data, { kind: 'add' });
      report.uploaded += 1;
    } else if (!local && remote) {
      await assets.put(path, assetType(path), await client.download(`/${path}`));
      report.downloaded += 1;
    }
  }

  if (changes.length) await library.apply(changes);
  return report;
}
