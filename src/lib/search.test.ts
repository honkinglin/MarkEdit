import { describe, expect, it } from 'vitest';
import { searchDocuments } from './search';

const doc = (id: string, name: string, content: string, updatedAt: number, deletedAt = null) => ({
  id,
  name,
  content,
  updatedAt,
  deletedAt: deletedAt as number | null,
});

const library = [
  doc('a', 'Meeting notes.md', 'Discussed the roadmap and budget.', 1),
  doc('b', 'Roadmap.md', 'Quarterly plans.', 2),
  doc('c', 'Recipes.md', 'Bread, soup, and a roadmap for dinner parties.', 3),
  { ...doc('d', 'Roadmap old.md', 'Trashed roadmap', 9), deletedAt: 10 },
];

describe('searchDocuments', () => {
  it('lists recent open documents for an empty query', () => {
    expect(searchDocuments(library, '  ').map((m) => m.document.id)).toEqual(['c', 'b', 'a']);
  });

  it('ranks title matches first, then by recency, and skips the trash', () => {
    expect(searchDocuments(library, 'ROADMAP').map((m) => m.document.id)).toEqual(['b', 'c', 'a']);
  });

  it('requires every word and shows a snippet around content matches', () => {
    const [match, ...rest] = searchDocuments(library, 'roadmap budget');
    expect(rest).toEqual([]);
    expect(match.document.id).toBe('a');
    expect(match.snippet).toContain('budget');
  });

  it('shortens long snippets with ellipses', () => {
    const long = doc('e', 'Long.md', `${'x '.repeat(100)}needle${' y'.repeat(100)}`, 1);
    const [match] = searchDocuments([long], 'needle');
    expect(match.snippet.startsWith('…')).toBe(true);
    expect(match.snippet.endsWith('…')).toBe(true);
    expect(match.snippet.length).toBeLessThan(140);
  });

  it('respects the limit', () => {
    expect(searchDocuments(library, '', 1)).toHaveLength(1);
  });
});
