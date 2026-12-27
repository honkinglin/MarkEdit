/**
 * Local image storage. Pasted and dropped images are kept in their own IndexedDB
 * database and referenced from Markdown by a relative path such as
 * `assets/3f9a1c2b7d4e.png`. The same path is used inside exported zip archives,
 * so the Markdown stays portable.
 */
export interface StoredAsset {
  path: string;
  type: string;
  data: ArrayBuffer;
  createdAt: number;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};
const ASSET_PATH = /^assets\/[a-f0-9]{12,32}\.(png|jpg|gif|webp)$/;
const ASSET_REFERENCE = /assets\/[a-f0-9]{12,32}\.(?:png|jpg|gif|webp)/g;

export const isAssetPath = (path: string) => ASSET_PATH.test(path);
export const assetType = (path: string) =>
  Object.entries(EXTENSIONS).find(([, extension]) => path.endsWith(`.${extension}`))?.[0] ??
  'application/octet-stream';

/** Unique asset paths referenced anywhere in the given Markdown sources. */
export function assetPaths(...sources: string[]) {
  return [...new Set(sources.flatMap((source) => source.match(ASSET_REFERENCE) ?? []))];
}

/** Points references at the assets folder `prefix` away, for files stored in subfolders. */
export const relativeAssets = (source: string, prefix: string) =>
  source.replace(ASSET_REFERENCE, (path) => prefix + path);

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let database: Promise<IDBDatabase> | null = null;
function open(name = 'markedit-assets') {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('assets', { keyPath: 'path' });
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
async function store(mode: IDBTransactionMode) {
  return (await open()).transaction('assets', mode).objectStore('assets');
}

export async function putAsset(asset: StoredAsset) {
  await request((await store('readwrite')).put(asset));
}
export async function getAsset(path: string): Promise<StoredAsset | undefined> {
  if (!isAssetPath(path)) return undefined;
  return request((await store('readonly')).get(path));
}

/** Images larger than this are made smaller when the setting is on. */
export const LARGE_IMAGE_BYTES = 1024 * 1024;
/** The most one stored image may take. */
export const MAX_STORED_IMAGE_BYTES = 5 * 1024 * 1024;
/** The largest image accepted for shrinking, e.g. an unedited phone photo. */
export const MAX_SHRINKABLE_BYTES = 30 * 1024 * 1024;

/** Saves an image file and returns its Markdown path. */
export async function saveImage(file: Blob): Promise<string> {
  const extension = EXTENSIONS[file.type];
  if (!extension) throw new Error(`Unsupported image type: ${file.type}`);
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const path = `assets/${id}.${extension}`;
  await putAsset({ path, type: file.type, data: await file.arrayBuffer(), createdAt: Date.now() });
  return path;
}

const objectUrls = new Map<string, string>();
const pending = new Map<string, Promise<string | undefined>>();
/**
 * Resolves an asset path to an object URL for display. Cached URLs are returned
 * synchronously so the preview does not flicker on re-render.
 */
export function resolveAsset(path: string): string | undefined | Promise<string | undefined> {
  if (!isAssetPath(path)) return undefined;
  const cached = objectUrls.get(path);
  if (cached) return cached;
  let load = pending.get(path);
  if (!load) {
    load = getAsset(path)
      .then((asset) => {
        if (!asset) return undefined;
        const url = URL.createObjectURL(new Blob([asset.data], { type: asset.type }));
        objectUrls.set(path, url);
        return url;
      })
      .catch(() => undefined)
      .finally(() => pending.delete(path));
    pending.set(path, load);
  }
  return load;
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
export function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
export async function assetDataUrl(path: string) {
  const asset = await getAsset(path);
  return asset ? `data:${asset.type};base64,${bytesToBase64(new Uint8Array(asset.data))}` : null;
}

export interface BackupAsset {
  path: string;
  type: string;
  data: string;
}
/** Collects stored images referenced by the given Markdown, base64-encoded for JSON backups. */
export async function collectAssets(sources: string[]): Promise<BackupAsset[]> {
  const assets = await Promise.all(assetPaths(...sources).map(getAsset));
  return assets
    .filter((asset): asset is StoredAsset => !!asset)
    .map((asset) => ({
      path: asset.path,
      type: asset.type,
      data: bytesToBase64(new Uint8Array(asset.data)),
    }));
}
/** Validates backup image entries; invalid entries are rejected as a whole. */
export function parseBackupAssets(value: unknown): BackupAsset[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Invalid assets');
  return value.map((entry: unknown) => {
    const item = entry as Partial<BackupAsset> | null;
    if (
      !item ||
      typeof item.path !== 'string' ||
      !isAssetPath(item.path) ||
      typeof item.data !== 'string' ||
      item.type !== assetType(item.path)
    )
      throw new Error('Invalid asset');
    return { path: item.path, type: item.type, data: item.data };
  });
}
export async function restoreAssets(assets: BackupAsset[]) {
  for (const asset of assets) {
    if (await getAsset(asset.path)) continue;
    const bytes = base64ToBytes(asset.data);
    await putAsset({
      path: asset.path,
      type: asset.type,
      data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      createdAt: Date.now(),
    });
  }
}

export const UNUSED_ASSET_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Deletes stored images that no Markdown source references. Recent images are
 * kept regardless: another tab may hold unsaved text that uses them, and undo
 * can bring back a reference that was just removed. Returns the paths deleted.
 */
export async function cleanupUnusedAssets(
  sources: string[],
  { olderThan = UNUSED_ASSET_GRACE_MS, now = Date.now() } = {},
): Promise<string[]> {
  const referenced = new Set(assetPaths(...sources));
  const objects = await store('readwrite');
  const removed: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const transaction = objects.transaction;
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    const cursor = objects.openCursor();
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (!current) return;
      const asset = current.value as StoredAsset;
      if (!referenced.has(asset.path) && now - asset.createdAt >= olderThan) {
        current.delete();
        removed.push(asset.path);
      }
      current.continue();
    };
  });
  for (const path of removed) {
    const url = objectUrls.get(path);
    if (url) URL.revokeObjectURL(url);
    objectUrls.delete(path);
  }
  return removed;
}

/** Number of stored images. */
export async function assetCount() {
  return request((await store('readonly')).count());
}
