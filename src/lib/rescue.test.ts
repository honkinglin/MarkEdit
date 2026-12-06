// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { clearRescue, readRescues, resolveRescue, writeRescue } from './rescue';

const rescue = { id: 'a', revision: 3, name: 'a.md', content: 'new', savedAt: 1 };
const stored = { name: 'a.md', content: 'old', revision: 3, deletedAt: null };

describe('rescued edits', () => {
  beforeEach(() => localStorage.clear());

  it('stores one entry per document and drops damaged ones', () => {
    expect(writeRescue(rescue)).toBe(true);
    writeRescue({ ...rescue, id: 'b' });
    localStorage.setItem('markedit-unsaved:bad', '{oops');
    localStorage.setItem('markedit-unsaved:partial', JSON.stringify({ id: 'x' }));
    expect(
      readRescues()
        .map((item) => item.id)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(localStorage.getItem('markedit-unsaved:bad')).toBeNull();
    clearRescue('a');
    expect(readRescues().map((item) => item.id)).toEqual(['b']);
  });

  it('applies, discards, or copies depending on the stored document', () => {
    expect(resolveRescue(rescue, stored)).toBe('apply');
    expect(resolveRescue(rescue, { ...stored, content: 'new', revision: 4 })).toBe('discard');
    expect(resolveRescue(rescue, { ...stored, revision: 4 })).toBe('copy');
    expect(resolveRescue(rescue, { ...stored, deletedAt: 5 })).toBe('copy');
    expect(resolveRescue(rescue, undefined)).toBe('copy');
  });
});
