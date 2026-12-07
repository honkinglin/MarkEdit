import { describe, expect, it } from 'vitest';
import {
  applyTagStates,
  libraryView,
  normalizeTags,
  sortDocuments,
  tagCounts,
  tagStates,
} from './library';

const doc = (id: string, extra: Partial<Parameters<typeof libraryView>[0][number]> = {}) => ({
  id,
  name: `${id}.md`,
  content: '',
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null as number | null,
  ...extra,
});

describe('library', () => {
  it('normalizes tags', () => {
    expect(normalizeTags(['  #Work ', 'work', 'Ideas  later', '', 3, 'x'.repeat(40)])).toEqual([
      'Work',
      'Ideas later',
      'x'.repeat(32),
    ]);
  });

  it('counts tags on open documents only', () => {
    const docs = [
      doc('a', { tags: ['Work', 'Ideas'] }),
      doc('b', { tags: ['work'] }),
      doc('c', { tags: ['Trash only'], deletedAt: 1 }),
    ];
    expect(tagCounts(docs)).toEqual([
      { name: 'Ideas', count: 1 },
      { name: 'Work', count: 2 },
    ]);
  });

  it('sorts by name naturally, by creation, or by last edit', () => {
    const docs = [
      doc('a', { name: 'Note 10.md', createdAt: 3, updatedAt: 1 }),
      doc('b', { name: 'note 2.md', createdAt: 1, updatedAt: 3 }),
      doc('c', { name: 'Alpha.md', createdAt: 2, updatedAt: 2 }),
    ];
    const ids = (order: 'name' | 'created' | 'updated') =>
      sortDocuments(docs, order).map((entry) => entry.id);
    expect(ids('name')).toEqual(['c', 'b', 'a']);
    expect(ids('created')).toEqual(['a', 'c', 'b']);
    expect(ids('updated')).toEqual(['b', 'c', 'a']);
  });

  it('filters by tag and query, and puts pinned documents first', () => {
    const docs = [
      doc('a', { tags: ['Work'], pinned: true, content: 'budget' }),
      doc('b', { tags: ['work'], content: 'roadmap' }),
      doc('c', { content: 'budget' }),
      doc('d', { tags: ['Work'], deletedAt: 1 }),
    ];
    const view = libraryView(docs, { query: '', tag: 'WORK', trash: false, order: 'updated' });
    expect(view.pinned.map((entry) => entry.id)).toEqual(['a']);
    expect(view.others.map((entry) => entry.id)).toEqual(['b']);
    const search = libraryView(docs, {
      query: 'budget',
      tag: null,
      trash: false,
      order: 'updated',
    });
    expect([...search.pinned, ...search.others].map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(
      libraryView(docs, { query: 'work', tag: null, trash: false, order: 'updated' }).others,
    ).toHaveLength(1);
    expect(
      libraryView(docs, { query: '', tag: null, trash: true, order: 'updated' }).others,
    ).toHaveLength(1);
  });

  it('edits tags on several documents at once', () => {
    const docs = [doc('a', { tags: ['Work', 'Ideas'] }), doc('b', { tags: ['Work'] })];
    const states = tagStates(docs, ['Work', 'Ideas', 'Home']);
    expect(states.map((entry) => entry.state)).toEqual(['all', 'some', 'none']);
    const next = [
      { tag: 'Work', state: 'none' as const },
      { tag: 'Ideas', state: 'some' as const },
      { tag: 'Home', state: 'all' as const },
    ];
    expect(applyTagStates(docs[0], next)).toEqual(['Ideas', 'Home']);
    expect(applyTagStates(docs[1], next)).toEqual(['Home']);
  });
});
