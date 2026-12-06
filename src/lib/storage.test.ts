// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_INTERVAL,
  FIRST_BACKUP_AFTER,
  backupReminder,
  formatBytes,
  readBackupState,
  writeBackupState,
} from './storage';

const DAY = 24 * 60 * 60 * 1000;

describe('backupReminder', () => {
  const start = 1_000_000_000_000;

  it('stays quiet until the first week has passed with real edits', () => {
    const state = { firstSeenAt: start, lastBackupAt: null, snoozedUntil: 0 };
    const welcome = [{ updatedAt: start }];
    expect(backupReminder(state, welcome, start + 30 * DAY)).toBeNull();
    const edited = [{ updatedAt: start + DAY }];
    expect(backupReminder(state, edited, start + FIRST_BACKUP_AFTER - 1)).toBeNull();
    expect(backupReminder(state, edited, start + FIRST_BACKUP_AFTER)).toEqual({
      never: true,
      days: 7,
    });
  });

  it('reminds two weeks after the last backup only when something changed since', () => {
    const state = { firstSeenAt: 0, lastBackupAt: start, snoozedUntil: 0 };
    const later = start + BACKUP_INTERVAL + DAY;
    expect(backupReminder(state, [{ updatedAt: start - DAY }], later)).toBeNull();
    expect(backupReminder(state, [{ updatedAt: start + DAY }], later)).toEqual({
      never: false,
      days: 15,
    });
  });

  it('respects a snooze', () => {
    const state = { firstSeenAt: 0, lastBackupAt: start, snoozedUntil: start + 30 * DAY };
    expect(backupReminder(state, [{ updatedAt: start + DAY }], start + 20 * DAY)).toBeNull();
  });
});

describe('backup state', () => {
  beforeEach(() => localStorage.clear());

  it('starts fresh, persists, and ignores damaged values', () => {
    const fresh = readBackupState(42);
    expect(fresh).toEqual({ firstSeenAt: 42, lastBackupAt: null, snoozedUntil: 0 });
    writeBackupState({ ...fresh, lastBackupAt: 100 });
    expect(readBackupState(999).lastBackupAt).toBe(100);
    localStorage.setItem('markedit-backup', '{bad');
    expect(readBackupState(7).firstSeenAt).toBe(7);
  });
});

describe('formatBytes', () => {
  it('uses binary units with sensible precision', () => {
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(300 * 1024 * 1024, 'en')).toBe('300 MB');
  });
});
