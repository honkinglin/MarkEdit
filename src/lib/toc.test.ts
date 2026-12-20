import { describe, expect, it } from 'vitest';
import { tableOfContents, updateTableOfContents } from './toc';

describe('table of contents', () => {
  it('lists headings up to level 3 as nested links, skipping a lone title', () => {
    const markdown = [
      '---',
      'title: Notes',
      '---',
      '# Guide',
      '## Install',
      '### On macOS',
      '#### Details',
      '## Use [it] *now*',
      '```',
      '## Not a heading',
      '```',
    ].join('\n');
    expect(tableOfContents(markdown)).toBe(
      [
        '- [Install](#install)',
        '  - [On macOS](#on-macos)',
        '- [Use \\[it\\] now](#use-it-now)',
      ].join('\n'),
    );
  });

  it('keeps several level 1 headings and returns nothing without headings', () => {
    expect(tableOfContents('# One\n## A\n# Two')).toBe('- [One](#one)\n  - [A](#a)\n- [Two](#two)');
    expect(tableOfContents('plain text')).toBe('');
  });

  it('rebuilds an existing table of contents in place', () => {
    const markdown = [
      '# Title',
      '',
      '- [Old](#old)',
      '',
      '## Renamed',
      '## Added',
      '',
      '```md',
      '- [Code](#code)',
      '```',
    ].join('\n');
    const updated = updateTableOfContents(markdown);
    expect(updated).toEqual({
      content: markdown.replace('- [Old](#old)', '- [Renamed](#renamed)\n- [Added](#added)'),
      line: 3,
    });
    if (!updated || updated === 'current') throw new Error('expected an update');
    expect(updateTableOfContents(updated.content)).toBe('current');
  });

  it('ignores link lists inside code and documents without one', () => {
    expect(updateTableOfContents('# A\n\n```\n- [x](#x)\n```')).toBeNull();
    expect(updateTableOfContents('# A\n\n- [site](https://example.com)')).toBeNull();
  });
});
