import { describe, expect, it } from 'vitest';
import { diffLines, diffRows, revertChange } from './lineDiff';

/** Length of the longest common subsequence, the reference for a minimal diff. */
function lcs(a: string[], b: string[]) {
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  return table[0][0];
}

describe('diffLines', () => {
  it('finds minimal changes and can undo each one', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 300; round += 1) {
      const lines = () =>
        Array.from({ length: Math.floor(random() * 12) }, () => 'abcd'[Math.floor(random() * 4)]);
      const before = lines();
      const after = lines();
      const diff = diffLines(before.join('\n'), after.join('\n'));
      const a = diff.before;
      const b = diff.after;
      expect(a.length - diff.removed).toBe(lcs(a, b));
      expect(b.length - diff.added).toBe(lcs(a, b));
      // Undoing every change, last first, gives back the original.
      let text = b.join('\n');
      for (let index = diff.changes.length - 1; index >= 0; index -= 1) {
        text = revertChange({ ...diff, after: text.split('\n') }, index);
      }
      expect(text).toBe(a.join('\n'));
    }
  });

  it('shows changes with a few lines of context', () => {
    const before = Array.from({ length: 20 }, (_, index) => `line ${index}`);
    const after = [...before];
    after[10] = 'changed';
    const diff = diffLines(before.join('\n'), after.join('\n'));
    expect(diff).toMatchObject({ removed: 1, added: 1 });
    const rows = diffRows(diff);
    expect(rows.map((row) => row.kind)).toEqual([
      'skipped',
      'same',
      'same',
      'same',
      'removed',
      'added',
      'same',
      'same',
      'same',
      'skipped',
    ]);
    expect(revertChange(diff, 0)).toBe(before.join('\n'));
    expect(diffLines('same', 'same').changes).toEqual([]);
  });

  it('stays fast on large, very different texts', () => {
    const a = Array.from({ length: 20000 }, (_, index) => `a${index}`).join('\n');
    const b = Array.from({ length: 20000 }, (_, index) => `b${index}`).join('\n');
    const started = performance.now();
    const diff = diffLines(a, b);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(revertChange(diff, 0)).toBe(a);
  });
});
