import { describe, expect, it } from 'vitest';
import {
  allFolders,
  folderTree,
  isWithin,
  movedPath,
  normalizeFolder,
  parentFolder,
} from './folders';

describe('folders', () => {
  it('normalizes folder paths', () => {
    expect(normalizeFolder(' Work /  Q3  plans/ ')).toBe('Work/Q3 plans');
    expect(normalizeFolder('a\\b/../c/./d:e')).toBe('a/b/c/de');
    expect(normalizeFolder('/')).toBe('');
    expect(normalizeFolder(42)).toBe('');
    expect(normalizeFolder('1/2/3/4/5/6/7/8/9/10')).toBe('1/2/3/4/5/6/7/8');
    expect(parentFolder('a/b/c')).toBe('a/b');
    expect(parentFolder('a')).toBe('');
  });

  it('moves folders with their subfolders, ignoring case', () => {
    expect(isWithin('Work/Q3', 'work')).toBe(true);
    expect(isWithin('Workshop', 'Work')).toBe(false);
    expect(movedPath('Work/Q3', 'work', 'Jobs')).toBe('Jobs/Q3');
    expect(movedPath('Workshop', 'Work', 'Jobs')).toBe('Workshop');
    expect(movedPath('Work', 'Work', 'Archive/Work')).toBe('Archive/Work');
  });

  it('lists folders as a tree with counts', () => {
    expect(allFolders(['a/b', 'A/c', 'd'])).toEqual(['a', 'a/b', 'a/c', 'd']);
    const tree = folderTree(
      [
        { folder: 'Work/Q3', deletedAt: null },
        { folder: 'Work', deletedAt: null },
        { folder: 'work/q3', deletedAt: null },
        { folder: 'Old', deletedAt: 1 },
        { deletedAt: null },
      ],
      ['Ideas', 'Work 2'],
    );
    expect(tree.map((node) => [node.path, node.depth, node.documents, node.total])).toEqual([
      ['Ideas', 0, 0, 0],
      ['Work', 0, 1, 3],
      ['Work/Q3', 1, 2, 2],
      ['Work 2', 0, 0, 0],
    ]);
  });
});
