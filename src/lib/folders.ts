/**
 * Folders: a document's `folder` is a path such as `Work/Q3` ('' or absent for
 * the top level). Folders exist while they hold documents; empty ones the user
 * made are remembered separately so they do not vanish before use.
 */
export const MAX_FOLDER_DEPTH = 8;
const MAX_SEGMENT_LENGTH = 64;

/** Trims each part, drops empty, `.` and `..` parts and characters file systems refuse. */
export function normalizeFolder(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return (
    raw
      .split(/[/\\]/)
      // eslint-disable-next-line no-control-regex
      .map((part) =>
        part
          .replace(/[\u0000-\u001f:*?"<>|]/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .map((part) => part.slice(0, MAX_SEGMENT_LENGTH).trim())
      .filter((part) => part && part !== '.' && part !== '..')
      .slice(0, MAX_FOLDER_DEPTH)
      .join('/')
  );
}

export const folderOf = (doc: { folder?: string }) => doc.folder ?? '';
export const folderName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const parentFolder = (path: string) =>
  path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

const key = (path: string) => path.toLocaleLowerCase();
/** Whether `path` is `folder` or inside it (case-insensitive, like Dropbox). */
export function isWithin(path: string, folder: string) {
  if (!folder) return true;
  return key(path) === key(folder) || key(path).startsWith(`${key(folder)}/`);
}

/** The new path of `path` after `from` is renamed or moved to `to`. */
export function movedPath(path: string, from: string, to: string) {
  if (!isWithin(path, from) || !from) return path;
  return normalizeFolder(to + path.slice(from.length));
}

/** Every folder and its ancestors, without case-insensitive duplicates. */
export function allFolders(paths: Iterable<string>) {
  const found = new Map<string, string>();
  for (const path of paths) {
    const parts = normalizeFolder(path).split('/').filter(Boolean);
    // A part spelled differently in case joins the folder already seen.
    let parent = '';
    for (const part of parts) {
      const folder = parent ? `${parent}/${part}` : part;
      if (!found.has(key(folder))) found.set(key(folder), folder);
      parent = found.get(key(folder))!;
    }
  }
  return [...found.values()];
}

export interface FolderNode {
  path: string;
  name: string;
  depth: number;
  /** Documents directly inside. */
  documents: number;
  /** Documents inside, including in subfolders. */
  total: number;
}

/** Folders in display order (each followed by its subfolders), with document counts. */
export function folderTree(
  documents: readonly { folder?: string; deletedAt: number | null }[],
  extra: readonly string[] = [],
  locale?: string,
): FolderNode[] {
  const open = documents.filter((doc) => doc.deletedAt === null);
  const folders = allFolders([...open.map(folderOf), ...extra]);
  const nodes = folders.map((path) => ({
    path,
    name: folderName(path),
    depth: path.split('/').length - 1,
    documents: open.filter((doc) => key(folderOf(doc)) === key(path)).length,
    total: open.filter((doc) => folderOf(doc) && isWithin(folderOf(doc), path)).length,
  }));
  const compare = (a: string, b: string) =>
    a.localeCompare(b, locale, { numeric: true, sensitivity: 'base' });
  // Sorting part by part keeps every folder right before its subfolders.
  return nodes.sort((a, b) => {
    const left = a.path.split('/');
    const right = b.path.split('/');
    for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
      const order = compare(left[index], right[index]);
      if (order) return order;
    }
    return left.length - right.length;
  });
}

/** Empty folders the user created, remembered in this browser. */
const EXTRA_KEY = 'markedit-folders';
export function readExtraFolders(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '[]');
    return Array.isArray(value) ? allFolders(value.map(normalizeFolder).filter(Boolean)) : [];
  } catch {
    return [];
  }
}
export function saveExtraFolders(folders: readonly string[]) {
  try {
    localStorage.setItem(EXTRA_KEY, JSON.stringify(folders));
  } catch {
    // Empty folders are a convenience; folders with documents are stored with them.
  }
}
