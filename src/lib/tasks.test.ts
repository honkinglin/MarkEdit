import { describe, expect, it } from 'vitest';
import { findTask } from './tasks';

describe('findTask', () => {
  const box = (markdown: string, line: number, checked = false) => {
    const at = findTask(markdown, line, checked);
    return at === null ? null : markdown.slice(at - 1, at + 2);
  };
  it('finds the box of nested, numbered, and quoted tasks', () => {
    const markdown = '# A\n\n- [ ] one\n  - [x] two\n> 1. [X] three\n- - [ ] four';
    expect(box(markdown, 3)).toBe('[ ]');
    expect(box(markdown, 4, true)).toBe('[x]');
    expect(box(markdown, 5, true)).toBe('[X]');
    expect(findTask(markdown, 6, false)).toBe(markdown.indexOf('[ ] four') + 1);
  });
  it('finds a box on the line after its marker', () => {
    expect(findTask('-\n  [ ] later', 1, false)).toBe(5);
  });
  it('ignores other lines, and boxes already in the wanted state', () => {
    expect(findTask('- [x] done', 1, false)).toBeNull();
    expect(findTask('- item\n- [ ] next', 1, false)).toBeNull();
    expect(findTask('text [ ] here', 1, false)).toBeNull();
    expect(findTask('- [ ](link)', 1, false)).toBeNull();
    expect(findTask('- [ ] one', 9, false)).toBeNull();
  });
});
