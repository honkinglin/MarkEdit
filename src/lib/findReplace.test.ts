import { describe, expect, it } from 'vitest';
import { buildPattern, countMatches, matchingLines, replaceMatches } from './findReplace';
import type { FindOptions } from './findReplace';

const options = (query: string, extra: Partial<FindOptions> = {}): FindOptions => ({
  query,
  caseSensitive: false,
  wholeWord: false,
  regexp: false,
  ...extra,
});
const pattern = (query: string, extra: Partial<FindOptions> = {}) => {
  const built = buildPattern(options(query, extra));
  if (!(built instanceof RegExp)) throw new Error(String(built));
  return built;
};

describe('find and replace across documents', () => {
  it('matches literally, ignoring case unless asked', () => {
    const text = 'Cat cat (cat) c.t';
    expect(countMatches(text, pattern('cat'))).toBe(3);
    expect(countMatches(text, pattern('cat', { caseSensitive: true }))).toBe(2);
    expect(countMatches(text, pattern('c.t'))).toBe(1);
    expect(countMatches(text, pattern('(cat)'))).toBe(1);
  });

  it('matches whole words, including non-Latin letters', () => {
    expect(countMatches('cat cats concat cat_ cat.', pattern('cat', { wholeWord: true }))).toBe(2);
    expect(countMatches('naïve naïveté', pattern('naïve', { wholeWord: true }))).toBe(1);
  });

  it('reports invalid regular expressions and ignores empty queries', () => {
    expect(buildPattern(options('(', { regexp: true }))).toBe('invalid');
    expect(buildPattern(options(''))).toBeNull();
  });

  it('skips empty matches', () => {
    expect(countMatches('a\nb', pattern('^', { regexp: true }))).toBe(0);
    expect(replaceMatches('ab', pattern('x*', { regexp: true }), '-', true)).toEqual({
      text: 'ab',
      count: 0,
    });
    expect(countMatches('😀😀', pattern('x?', { regexp: true }))).toBe(0);
  });

  it('lists matching lines with ranges', () => {
    const text = 'one cat\nno match\ncat and cat\n';
    expect(matchingLines(text, pattern('cat'))).toEqual([
      { line: 1, text: 'one cat', ranges: [[4, 7]] },
      {
        line: 3,
        text: 'cat and cat',
        ranges: [
          [0, 3],
          [8, 11],
        ],
      },
    ]);
    expect(matchingLines(text, pattern('cat'), 1)).toHaveLength(1);
  });

  it('clips matches that span lines to the first line', () => {
    expect(matchingLines('ab\ncd', pattern('b\\nc', { regexp: true }))).toEqual([
      { line: 1, text: 'ab', ranges: [[1, 2]] },
    ]);
  });

  it('replaces literally without a regular expression', () => {
    expect(replaceMatches('a cat, a Cat', pattern('cat'), '$1 dog', false)).toEqual({
      text: 'a $1 dog, a $1 dog',
      count: 2,
    });
  });

  it('expands groups with a regular expression', () => {
    const swap = pattern('(\\w+)@(?<host>\\w+)', { regexp: true });
    expect(replaceMatches('me@home', swap, '$2 <- $1 ($<host>) $$ $& $9', true).text).toBe(
      'home <- me (home) $ me@home $9',
    );
  });

  it('leaves text untouched when nothing matches', () => {
    const text = 'nothing here';
    expect(replaceMatches(text, pattern('cat'), 'dog', false)).toEqual({ text, count: 0 });
  });
});
