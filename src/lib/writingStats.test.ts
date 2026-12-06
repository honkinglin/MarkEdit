// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { countText, readGoals, readingMinutes, writeGoals } from './writingStats';

describe('countText', () => {
  it('counts Latin words and ignores Markdown punctuation and link targets', () => {
    expect(
      countText('# Hello, world!\n\n- It’s a [link](https://example.com/a-b) e.g. 3.14'),
    ).toEqual({ words: 7, characters: 58 });
  });

  it('counts each CJK character as a word, mixed with Latin', () => {
    expect(countText('我在用 MarkEdit 写作。').words).toBe(6);
    expect(countText('').words).toBe(0);
  });
});

describe('readingMinutes', () => {
  it('rounds to at least a minute once there is text', () => {
    expect(readingMinutes('')).toBe(0);
    expect(readingMinutes('word')).toBe(1);
    expect(readingMinutes(Array(690).fill('word').join(' '))).toBe(3);
    expect(readingMinutes('字'.repeat(1200))).toBe(3);
  });
});

describe('goals', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips and drops invalid entries', () => {
    writeGoals({ a: 500 });
    expect(readGoals()).toEqual({ a: 500 });
    localStorage.setItem('markedit-goals', JSON.stringify({ a: -1, b: 'x', c: 10 }));
    expect(readGoals()).toEqual({ c: 10 });
    localStorage.setItem('markedit-goals', '{bad');
    expect(readGoals()).toEqual({});
  });
});
