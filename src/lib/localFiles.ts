/**
 * Links documents to Markdown files on disk through the File System Access API
 * (Chromium browsers). A linked document is still stored in IndexedDB; saving
 * with ⌘/Ctrl S also writes the file. Handles survive reloads in their own
 * database, though browsers ask for write permission again after a restart.
 */

// The picker and permission APIs are not in TypeScript's DOM library yet.
interface PermissionedHandle extends FileSystemFileHandle {
  queryPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}
interface PickerType {
  description: string;
  accept: Record<string, string[]>;
}
interface PickerWindow {
  showOpenFilePicker?: (options: {
    multiple?: boolean;
    types?: PickerType[];
    excludeAcceptAllOption?: boolean;
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    types?: PickerType[];
  }) => Promise<FileSystemFileHandle>;
}

export interface LinkedFile {
  /** Document id. */
  id: string;
  handle: FileSystemFileHandle;
  name: string;
  /** Hash of the text last read from or written to the file. */
  syncedHash: string;
}

export const MARKDOWN_FILE = /\.(md|markdown|txt)$/i;
export const MAX_MARKDOWN_BYTES = 1024 * 1024;
const TYPES: PickerType[] = [
  {
    description: 'Markdown',
    accept: { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] },
  },
];

const picker = () => window as unknown as PickerWindow;
export const supportsFileAccess = () =>
  typeof window !== 'undefined' &&
  typeof picker().showOpenFilePicker === 'function' &&
  typeof picker().showSaveFilePicker === 'function';

/** FNV-1a: enough to tell whether the file is behind the document. */
export function contentHash(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/** Lets the user pick Markdown files. Cancelling returns an empty list. */
export async function pickMarkdownFiles(): Promise<FileSystemFileHandle[]> {
  try {
    return (await picker().showOpenFilePicker?.({ multiple: true, types: TYPES })) ?? [];
  } catch (error) {
    if (isAbort(error)) return [];
    throw error;
  }
}
/** Lets the user choose where to save. Cancelling returns null. */
export async function pickSaveFile(suggestedName: string) {
  try {
    return (await picker().showSaveFilePicker?.({ suggestedName, types: TYPES })) ?? null;
  } catch (error) {
    if (isAbort(error)) return null;
    throw error;
  }
}

/** Asks for write access when needed. Must run during a user gesture to show a prompt. */
export async function ensureWritable(handle: FileSystemFileHandle) {
  const permissioned = handle as PermissionedHandle;
  if (!permissioned.queryPermission || !permissioned.requestPermission) return true;
  if ((await permissioned.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await permissioned.requestPermission({ mode: 'readwrite' })) === 'granted';
}
export async function writeTextFile(handle: FileSystemFileHandle, text: string) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
let database: Promise<IDBDatabase> | null = null;
function open() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('markedit-files', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('links', { keyPath: 'id' });
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        database = null;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      database = null;
      reject(req.error);
    };
  });
  return database;
}
async function links(mode: IDBTransactionMode) {
  return (await open()).transaction('links', mode).objectStore('links');
}

export async function saveLink(link: LinkedFile) {
  await request((await links('readwrite')).put(link));
}
export async function getLink(id: string): Promise<LinkedFile | undefined> {
  return request((await links('readonly')).get(id));
}
export async function removeLink(id: string) {
  await request((await links('readwrite')).delete(id));
}
export async function allLinks(): Promise<LinkedFile[]> {
  return request((await links('readonly')).getAll());
}
/** The document already linked to this file, if any. */
export async function findLink(handle: FileSystemFileHandle) {
  for (const link of await allLinks())
    if (await link.handle.isSameEntry(handle).catch(() => false)) return link;
  return undefined;
}
