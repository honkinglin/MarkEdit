import { describe, expect, it } from 'vitest';
import { moveSection, sectionHeadings } from './sectionMove';
import { siblingTarget } from './sections';

const doc = `# Title

intro

## A

a text

### A.1

detail

## B

b text

## C

c text
`;

describe('moveSection', () => {
  it('moves a section with its subsections before another heading', () => {
    const moved = moveSection(doc, 4, 1)!;
    expect(moved.content).toBe(`# Title

intro

## C

c text

## A

a text

### A.1

detail

## B

b text
`);
    expect(moved.line).toBe(5);
  });

  it('moves a section down, including to the end', () => {
    const down = moveSection(doc, 1, 4)!;
    expect(down.content.split('\n').filter((line) => line.startsWith('#'))).toEqual([
      '# Title',
      '## B',
      '## A',
      '### A.1',
      '## C',
    ]);
    expect(down.content.split('\n')[down.line - 1]).toBe('## A');
    const last = moveSection(doc, 3, 5)!;
    expect(last.content.endsWith('## C\n\nc text\n\n## B\n\nb text\n')).toBe(true);
    expect(last.content.split('\n')[last.line - 1]).toBe('## B');
  });

  it('refuses moves into itself or to the same place', () => {
    expect(moveSection(doc, 1, 2)).toBeNull();
    expect(moveSection(doc, 1, 3)).toBeNull();
    expect(moveSection(doc, 1, 1)).toBeNull();
    expect(moveSection(doc, 9, 0)).toBeNull();
  });

  it('keeps front matter in place and counts its lines', () => {
    const text = '---\ntitle: x\n---\n\n## One\n\n1\n\n## Two\n\n2';
    expect(sectionHeadings(text).map((heading) => heading.line)).toEqual([5, 9]);
    expect(moveSection(text, 1, 0)!.content).toBe(
      '---\ntitle: x\n---\n\n## Two\n\n2\n\n## One\n\n1',
    );
  });
});

describe('siblingTarget', () => {
  const headings = sectionHeadings(doc);
  it('finds the place among siblings', () => {
    expect(siblingTarget(headings, 3, -1)).toBe(1);
    expect(siblingTarget(headings, 1, 1)).toBe(4);
    expect(siblingTarget(headings, 3, 1)).toBe(5);
  });
  it('stops at the edges of the parent section', () => {
    expect(siblingTarget(headings, 1, -1)).toBeNull();
    expect(siblingTarget(headings, 4, 1)).toBeNull();
    expect(siblingTarget(headings, 2, -1)).toBeNull();
    expect(siblingTarget(headings, 2, 1)).toBeNull();
    expect(siblingTarget(headings, 0, 1)).toBeNull();
  });
});
