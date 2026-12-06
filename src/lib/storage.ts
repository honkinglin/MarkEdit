/**
 * Browser storage health: whether IndexedDB data is protected from eviction,
 * how much space is used, and when the user last downloaded a backup.
 */
export interface StorageStatus {
  /** null when the browser does not support the Storage API. */
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
}

export async function storageStatus(): Promise<StorageStatus> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  const [persisted, estimate] = await Promise.all([
    storage?.persisted ? storage.persisted().catch(() => null) : null,
    storage?.estimate ? storage.estimate().catch(() => null) : null,
  ]);
  return { persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null };
}

/** Asks the browser to keep this site's data. Some browsers show a prompt. */
export async function requestPersistence() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number, locale?: string) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString(locale, { maximumFractionDigits: digits })} ${units[unit]}`;
}

const BACKUP_KEY = 'markedit-backup';
const DAY = 24 * 60 * 60 * 1000;
/** Remind after this long without a backup once there are new changes. */
export const BACKUP_INTERVAL = 14 * DAY;
/** First reminder for people who have never backed up. */
export const FIRST_BACKUP_AFTER = 7 * DAY;
export const SNOOZE = 7 * DAY;

export interface BackupState {
  firstSeenAt: number;
  lastBackupAt: number | null;
  snoozedUntil: number;
}

export function readBackupState(now = Date.now()): BackupState {
  try {
    const value = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? 'null') as Partial<BackupState>;
    if (value && typeof value.firstSeenAt === 'number')
      return {
        firstSeenAt: value.firstSeenAt,
        lastBackupAt: typeof value.lastBackupAt === 'number' ? value.lastBackupAt : null,
        snoozedUntil: typeof value.snoozedUntil === 'number' ? value.snoozedUntil : 0,
      };
  } catch {
    // Fall through and start fresh.
  }
  const fresh = { firstSeenAt: now, lastBackupAt: null, snoozedUntil: 0 };
  writeBackupState(fresh);
  return fresh;
}
export function writeBackupState(state: BackupState) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: reminders simply stay off.
  }
}

/**
 * Decides whether to suggest a backup. Only edits made after the last backup
 * (or after the first visit, so the untouched welcome document does not count)
 * make a reminder worth showing.
 */
export function backupReminder(
  state: BackupState,
  documents: { updatedAt: number }[],
  now = Date.now(),
): { never: boolean; days: number } | null {
  if (now < state.snoozedUntil) return null;
  const since = state.lastBackupAt ?? state.firstSeenAt;
  // A small margin keeps documents created during the first visit from counting.
  const changed = documents.some((doc) => doc.updatedAt > since + 60_000);
  if (!changed) return null;
  const wait = state.lastBackupAt === null ? FIRST_BACKUP_AFTER : BACKUP_INTERVAL;
  if (now - since < wait) return null;
  return { never: state.lastBackupAt === null, days: Math.floor((now - since) / DAY) };
}
