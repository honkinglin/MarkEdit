import { describe, expect, it } from 'vitest';
import { cellAt, displayWidth, findTable, formatTable, parseTable, splitRow } from './tables';

describe('tables', () => {
  it('splits rows on unescaped pipes', () => {
    expect(splitRow('| a | b\\|c | `d` |')).toEqual(['a', 'b\\|c', '`d`']);
    expect(splitRow('a | b')).toEqual(['a', 'b']);
  });

  it('finds the table around a line and ignores pipes in prose', () => {
    const lines = ['text | with pipe', '', '| a | b |', '|---|---|', '| 1 | 2 |', 'after'];
    expect(findTable(lines, 0)).toBeNull();
    expect(findTable(lines, 3)).toEqual({ start: 2, end: 4 });
    expect(findTable(lines, 4)).toEqual({ start: 2, end: 4 });
    expect(findTable(lines, 5)).toBeNull();
  });

  it('aligns columns, pads short rows, and respects alignment markers', () => {
    const table = parseTable(['| Name | Qty |', '|:-:|--:|', '| 苹果 | 3 |', '| Banana |']);
    expect(formatTable(table).text).toBe(
      ['|  Name  | Qty |', '| :----: | --: |', '|  苹果  |   3 |', '| Banana |     |'].join('\n'),
    );
  });

  it('reports where each cell sits in the formatted text', () => {
    const { text, cells } = formatTable(parseTable(['| a | bb |', '| - | - |', '| c | d |']));
    const [from, to] = cells[1][1];
    expect(text.slice(from, to)).toBe('d');
    expect(text.slice(...cells[0][0])).toBe('a');
  });

  it('finds the cell under a column offset', () => {
    expect(cellAt('| a | b | c |', 2)).toBe(0);
    expect(cellAt('| a | b | c |', 6)).toBe(1);
    expect(cellAt('a | b', 4)).toBe(1);
    expect(cellAt('| a\\|x | b |', 5)).toBe(0);
  });

  it('measures wide characters as two columns', () => {
    expect(displayWidth('ab')).toBe(2);
    expect(displayWidth('中文')).toBe(4);
  });
});
