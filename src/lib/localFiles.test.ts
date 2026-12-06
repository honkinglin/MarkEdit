import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  MARKDOWN_FILE,
  allLinks,
  contentHash,
  getLink,
  removeLink,
  saveLink,
  supportsFileAccess,
} from './localFiles';

describe('local file links', () => {
  it('hashes content so stale files can be detected', () => {
    expect(contentHash('# Hello')).toBe(contentHash('# Hello'));
    expect(contentHash('# Hello')).not.toBe(contentHash('# Hello!'));
    expect(contentHash('')).toMatch(/^0-/);
  });

  it('accepts Markdown and text file names only', () => {
    expect(MARKDOWN_FILE.test('notes.md')).toBe(true);
    expect(MARKDOWN_FILE.test('README.MARKDOWN')).toBe(true);
    expect(MARKDOWN_FILE.test('todo.txt')).toBe(true);
    expect(MARKDOWN_FILE.test('photo.png')).toBe(false);
  });

  it('stores, lists, and removes links by document id', async () => {
    // Real handles are structured-cloneable; a plain object stands in here.
    const handle = { kind: 'file', name: 'notes.md' } as unknown as FileSystemFileHandle;
    await saveLink({ id: 'doc-1', handle, name: 'notes.md', syncedHash: contentHash('a') });
    expect((await getLink('doc-1'))?.name).toBe('notes.md');
    expect(await allLinks()).toHaveLength(1);
    await removeLink('doc-1');
    expect(await getLink('doc-1')).toBeUndefined();
  });

  it('reports no file access outside Chromium-style browsers', () => {
    expect(supportsFileAccess()).toBe(false);
  });
});
