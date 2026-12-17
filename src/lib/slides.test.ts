import { describe, expect, it } from 'vitest';
import { splitSlides } from './slides';

describe('splitSlides', () => {
  it('splits on --- lines that follow a blank line', () => {
    expect(splitSlides('# One\n\ntext\n\n---\n\n# Two\n\n---\n\nThree')).toEqual([
      '# One\n\ntext',
      '# Two',
      'Three',
    ]);
  });

  it('treats --- right under text as a heading underline, not a break', () => {
    expect(splitSlides('Title\n---\n\nmore')).toEqual(['Title\n---\n\nmore']);
  });

  it('ignores front matter and --- inside fenced code', () => {
    const doc = '---\ntitle: Deck\n---\n\n# A\n\n```yaml\n\n---\n```\n\n---\n\n# B';
    expect(splitSlides(doc)).toEqual(['# A\n\n```yaml\n\n---\n```', '# B']);
  });

  it('falls back to level 1 and 2 headings, keeping text before the first one', () => {
    expect(splitSlides('intro\n\n# A\n\na\n\n## B\n\n### b\n\n```\n# not\n```')).toEqual([
      'intro',
      '# A\n\na',
      '## B\n\n### b\n\n```\n# not\n```',
    ]);
  });

  it('drops empty slides and always returns at least one', () => {
    expect(splitSlides('\n---\n\n---\n\nonly')).toEqual(['only']);
    expect(splitSlides('')).toEqual(['']);
  });
});
