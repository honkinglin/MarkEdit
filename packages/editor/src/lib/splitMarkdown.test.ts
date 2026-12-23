import { describe, expect, it } from 'vitest';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { headingAnchors } from './headings';
import { parsePart, renderPart } from './renderMarkdown';
import { matchParts, splitMarkdown } from './splitMarkdown';
import type { SplitMarkdown } from './splitMarkdown';

function html({ parts, definitions }: SplitMarkdown) {
  const parsed = parts.map((part) => parsePart(part.source, definitions, 'en'));
  const anchors = headingAnchors(parsed.flatMap((part) => part.headings));
  let from = 0;
  return renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      ...parsed.flatMap((part, index) => [
        index ? '\n' : '',
        renderPart(
          part,
          parts[index].line,
          anchors.slice(from, (from += part.headings.length)),
          {},
          'Untitled',
        ),
      ]),
    ),
  )
    .replace(/\n+/g, '\n')
    .trim();
}
const whole = (markdown: string) =>
  html({ parts: [{ source: markdown, line: 0 }], definitions: '' });
const starts = (markdown: string) =>
  splitMarkdown(markdown, 0).parts.map((part) => part.source.split('\n')[0]);

describe('splitMarkdown', () => {
  it('cuts before headings and gives each part its line', () => {
    const { parts } = splitMarkdown('# A\n\ntext\n\n## B\n\n- x\n\n## C', 0);
    expect(parts).toEqual([
      { source: '# A\n\ntext\n', line: 0 },
      { source: '## B\n\n- x\n', line: 4 },
      { source: '## C', line: 8 },
    ]);
  });
  it('leaves short documents whole', () => {
    expect(splitMarkdown('# A\n\n# B').parts).toHaveLength(1);
  });
  it.each([
    ['fence', '```sh\n\n# no\n\n```'],
    ['tilde fence with backticks inside', '~~~\n\n```\n\n# no\n\n~~~'],
    ['longer fence', '````\n```\n\n# no\n\n````'],
    ['math', '$$\n\n# no\n\n$$'],
    ['comment', '<!--\n\n# no\n\n-->'],
    ['script', '<script>\n\n# no\n\n</script>'],
    ['fence below a tag', '<div>\n```\n</div>\n\n```sh\n\n# no\n\n```'],
    ['indented fence', '  ```\n\n# no\n\n  ```'],
  ])('does not cut inside: %s', (_name, block) => {
    expect(starts(`# A\n\n${block}\n\n# B`)).not.toContain('# no');
  });
  it('cuts again after a fence in a list item', () => {
    expect(starts('- a\n\n  ```js\n  x\n  ```\n\n# B\n\n# C')).toEqual(['- a', '# B', '# C']);
  });
  it('applies link definitions to every part, and stays whole for footnotes', () => {
    const links =
      '# A\n\n[one][x]\n\n# B\n\n[x]: https://example.com "T"\n[x]: https://second.test';
    const split = splitMarkdown(links, 0);
    expect(split.parts).toHaveLength(2);
    expect(html(split)).toBe(whole(links));
    expect(html(split)).toContain('href="https://example.com"');
    expect(splitMarkdown('# A[^1]\n\n# B\n\n[^1]: Note', 0).parts).toHaveLength(1);
  });
  it('numbers repeated headings across parts', () => {
    const { parts, definitions } = splitMarkdown('# A\n\n# A\n\n# A', 0);
    expect(parts).toHaveLength(3);
    expect(html({ parts, definitions })).toContain('id="heading-a-2"');
  });

  it('renders the same as the whole document, for random documents', () => {
    const pieces = (
      '# A|## A b|#|#no|text|文字|more text `x`|- item|  - nested|1. one|10. ten|   three|' +
      '  two|    four|\tTab|> quote|> # quoted|> ```|```|```js|  ```|   ```|    ```|- ```|~~~|  ~~~|' +
      '````|$$|  $$|$$x$$|a $$|<!--|-->|<div>|</div>|<b>x</b>|<pre>|</pre>|  <script>|</script>|<?x|?>|' +
      '===|---|| a | b ||| - | - ||[x]: /u|[y]: <v> "t"|  [z]: /w|[x]|[y][x] z|[z]|"title"|' +
      '[^1]: note|[^1]|`a|　|$x$|- [x] done|*|+ plus|\\|&amp;|[a]:|<https://a.b>|> [!NOTE]'
    ).split('|');
    let seed = 7;
    const random = (limit: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return (seed >> 8) % limit;
    };
    const rounds = Number(process.env.SPLIT_ROUNDS ?? 1500);
    let split = 0;
    for (let round = 0; round < rounds; round += 1) {
      // A few kinds of line per document, so that openers and closers meet.
      const kinds = Array.from({ length: 3 + random(6) }, () => pieces[random(pieces.length)]);
      const eol = random(8) ? '\n' : '\r\n';
      let markdown = '';
      for (let line = 4 + random(24); line > 0; line -= 1) {
        const pick = random(10);
        const text = pick < 3 ? '' : pick < 5 ? '# H' : kinds[random(kinds.length)];
        // With CRLF, micromark ends an unclosed fence like this one line later at the end of input.
        if (text === '- ```' && eol === '\r\n') continue;
        markdown += text + eol;
      }
      const result = splitMarkdown(markdown, 0);
      if (result.parts.length > 1) split += 1;
      expect(result.parts.map((part) => part.source).join('\n')).toBe(markdown);
      let expected: string;
      try {
        expected = whole(markdown);
      } catch {
        // Development builds of the parser reject a few odd task lists by themselves.
        continue;
      }
      expect(html(result), JSON.stringify(markdown)).toBe(expected);
    }
    expect(split).toBeGreaterThan(rounds / 3);
  });
});

describe('matchParts', () => {
  it('keeps the identity of unchanged parts around an edit', () => {
    const before = { sources: ['a', 'b', 'c'], keys: [0, 1, 2] };
    expect(matchParts(before, ['a', 'B', 'c'])).toEqual([0, 1, 2]);
    expect(matchParts(before, ['a', 'b', 'new', 'c'])).toEqual([0, 1, 3, 2]);
    expect(matchParts(before, ['b', 'c'])).toEqual([1, 2]);
    expect(matchParts(before, ['a', 'a', 'b', 'c'])).toEqual([0, 3, 1, 2]);
    expect(matchParts({ sources: [], keys: [] }, ['a', 'b'])).toEqual([0, 1]);
  });
});
