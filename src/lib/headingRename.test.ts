import { describe, expect, it } from 'vitest';
import { headingLinks, headingSource, renameHeading } from './headingRename';

const library = (...contents: string[]) =>
  contents.map((content, at) => ({
    id: `d${at}`,
    name: ['Plan.md', 'Notes.md', 'Other.md'][at],
    deletedAt: null as number | null,
    content,
  }));
function rename(docs: ReturnType<typeof library>, index: number, text: string) {
  const renamed = renameHeading(docs, 'd0', index, text);
  return renamed && docs.map((doc) => renamed.update(doc).text);
}

describe('renameHeading', () => {
  it('updates links in this document and in others', () => {
    const docs = library(
      '# Plan\n\n- [Goals](#goals)\n- [why](#goals "tip")\n\n## Goals ##\n\n[[#goals]] [[Plan#Goals|x]]\n\n[r]: #goals',
      'A [[plan#Goals]], [[Plan.md#goals\\|t]], [[Plan]], [[Other#Goals]], `[[Plan#Goals]]`, [a](#goals)',
      '## Goals\n\n[[#Goals]]',
    );
    expect(headingLinks(docs, 'd0', 1)).toEqual({ links: 7, documents: 2 });
    expect(rename(docs, 1, ' Our  aims ')).toEqual([
      '# Plan\n\n- [Our aims](#our-aims)\n- [why](#our-aims "tip")\n\n## Our aims ##\n\n[[#Our aims]] [[Plan#Our aims|x]]\n\n[r]: #our-aims',
      'A [[plan#Our aims]], [[Plan.md#Our aims\\|t]], [[Plan]], [[Other#Goals]], `[[Plan#Goals]]`, [a](#goals)',
      '## Goals\n\n[[#Goals]]',
    ]);
  });

  it('keeps links to repeated headings on the heading they meant', () => {
    const docs = library(
      '## Notes\n\n## Notes\n\n## Ideas\n\n[a](#notes) [b](#notes-1) [c](#ideas)',
      '[[Plan#Notes]] [[Plan#notes-1]] [[Plan#Ideas]]',
    );
    // The second “Notes” becomes the only one.
    expect(rename(docs, 0, 'First')).toEqual([
      '## First\n\n## Notes\n\n## Ideas\n\n[a](#first) [b](#notes) [c](#ideas)',
      '[[Plan#First]] [[Plan#Notes]] [[Plan#Ideas]]',
    ]);
    // A name that is already taken by an earlier heading.
    expect(rename(docs, 2, 'Notes')![1]).toBe('[[Plan#Notes]] [[Plan#notes-1]] [[Plan#notes-2]]');
    // …and by a later one, which gets the number instead.
    const later = library('## A\n\n## B', '[[Plan#A]] [[Plan#B]]');
    expect(rename(later, 0, 'B')![1]).toBe('[[Plan#B]] [[Plan#b-1]]');
  });

  it('handles formatting, Chinese, underlined, nested, and front matter headings', () => {
    expect(rename(library('## Use `x`\n\n[[#Use x]]'), 0, '**Bold** [[a]] `y`')![0]).toBe(
      '## **Bold** [[a]] `y`\n\n[[#bold-a-y]]',
    );
    expect(
      rename(library('# 目标\n\n[目标](#%E7%9B%AE%E6%A0%87)', '[[Plan#目标]]'), 0, '新的目标'),
    ).toEqual(['# 新的目标\n\n[新的目标](#新的目标)', '[[Plan#新的目标]]']);
    expect(rename(library('---\nt: 1\n---\nOld\n---\n\n> ## Quoted'), 0, 'New')![0]).toBe(
      '---\nt: 1\n---\nNew\n---\n\n> ## Quoted',
    );
    expect(rename(library('> ## Quoted\n\n- # Item'), 1, 'C #')![0]).toBe(
      '> ## Quoted\n\n- # C \\#',
    );
    expect(headingSource('two\nlines\n===', 1)).toBeNull();
    expect(headingSource('> ### A *b* ###', 1)).toBe('A *b*');
  });

  it('refuses text that would not stay the same heading', () => {
    const docs = library('Old\n---\n\ntext');
    expect(rename(docs, 0, '  ')).toBeNull();
    expect(rename(docs, 0, '- item')).toBeNull();
    expect(rename(docs, 0, '# Top')).toBeNull();
    expect(rename(docs, 5, 'x')).toBeNull();
  });
});
