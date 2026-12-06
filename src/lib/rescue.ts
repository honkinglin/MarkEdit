/**
 * Edits that were not yet in IndexedDB when the page went away. IndexedDB
 * writes are asynchronous and may not finish during unload, so the unsaved
 * text is also written synchronously to localStorage, one key per document,
 * and resolved on the next load.
 */
export interface Rescue {
  id: string;
  /** The stored revision the edits were based on. */
  revision: number;
  name: string;
  content: string;
  savedAt: number;
}

const PREFIX = 'markedit-unsaved:';

/** Returns false when the text could not be stored (quota or blocked storage). */
export function writeRescue(rescue: Rescue) {
  try {
    localStorage.setItem(PREFIX + rescue.id, JSON.stringify(rescue));
    return true;
  } catch {
    return false;
  }
}

export function clearRescue(id: string) {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    // Nothing to clear.
  }
}

export function readRescues(): Rescue[] {
  const found: Rescue[] = [];
  try {
    // Collect keys first: removing damaged entries while indexing would skip some.
    const keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter((key): key is string => !!key?.startsWith(PREFIX));
    for (const key of keys) {
      try {
        const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Rescue> | null;
        if (
          value &&
          typeof value.id === 'string' &&
          typeof value.revision === 'number' &&
          typeof value.name === 'string' &&
          typeof value.content === 'string'
        )
          found.push({
            id: value.id,
            revision: value.revision,
            name: value.name,
            content: value.content,
            savedAt: typeof value.savedAt === 'number' ? value.savedAt : 0,
          });
        else localStorage.removeItem(key);
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage unavailable: nothing to recover.
  }
  return found;
}

/**
 * What to do with rescued text, given the stored document:
 * - `discard`: the store already has it;
 * - `apply`: nothing changed since, so the edits continue where they left off;
 * - `copy`: the document changed elsewhere or is gone, so keep the text as a new document.
 */
export function resolveRescue(
  rescue: Rescue,
  stored: { name: string; content: string; revision: number; deletedAt: number | null } | undefined,
): 'discard' | 'apply' | 'copy' {
  if (stored && stored.name === rescue.name && stored.content === rescue.content) return 'discard';
  if (stored && stored.deletedAt === null && stored.revision === rescue.revision) return 'apply';
  return 'copy';
}
