/**
 * Line comparison for version history and sync conflicts: Myers' algorithm on
 * the lines between a common prefix and suffix. Very different large texts fall
 * back to one replaced block rather than taking long to compare.
 */

/** A run of lines that differs: `before[beforeStart, beforeEnd)` became `after[afterStart, afterEnd)`. */
export interface LineChange {
  beforeStart: number;
  beforeEnd: number;
  afterStart: number;
  afterEnd: number;
}

export type DiffRow =
  | { kind: 'same'; text: string; before: number; after: number }
  | { kind: 'removed'; text: string; before: number; change: number }
  | { kind: 'added'; text: string; after: number; change: number }
  /** Unchanged lines left out between changes. */
  | { kind: 'skipped'; count: number };

export interface LineDiff {
  before: string[];
  after: string[];
  changes: LineChange[];
  removed: number;
  added: number;
}

// Each edit step keeps a copy of the frontier; 1,000 steps stay within a few MB.
const MAX_EDITS = 1000;
export const splitLines = (text: string) => text.split(/\r\n|\r|\n/);

/** Myers' shortest edit script; returns null if it needs more than `MAX_EDITS` edits. */
function editScript(a: string[], b: string[]): [number, number][] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, MAX_EDITS);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        // Walk back to collect the matched (x, y) pairs.
        const matches: [number, number][] = [];
        let cx = n;
        let cy = m;
        for (let step = d; step > 0; step -= 1) {
          const prev = trace[step];
          const ck = cx - cy;
          const down =
            ck === -step || (ck !== step && prev[offset + ck - 1] < prev[offset + ck + 1]);
          const pk = down ? ck + 1 : ck - 1;
          const px = prev[offset + pk];
          const py = px - pk;
          while (cx > px + (down ? 0 : 1) && cy > py + (down ? 1 : 0)) {
            cx -= 1;
            cy -= 1;
            matches.push([cx, cy]);
          }
          cx = px;
          cy = py;
        }
        while (cx > 0 && cy > 0) {
          cx -= 1;
          cy -= 1;
          matches.push([cx, cy]);
        }
        return matches.reverse();
      }
    }
  }
  return null;
}

export function diffLines(beforeText: string, afterText: string): LineDiff {
  const before = splitLines(beforeText);
  const after = splitLines(afterText);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start])
    start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  const script = editScript(before.slice(start, endBefore), after.slice(start, endAfter)) ?? [];
  const changes: LineChange[] = [];
  let x = start;
  let y = start;
  for (const [mx, my] of [
    ...script.map(([a, b]) => [a + start, b + start]),
    [endBefore, endAfter],
  ]) {
    if (mx > x || my > y)
      changes.push({ beforeStart: x, beforeEnd: mx, afterStart: y, afterEnd: my });
    x = mx + 1;
    y = my + 1;
  }
  return {
    before,
    after,
    changes,
    removed: changes.reduce((sum, change) => sum + change.beforeEnd - change.beforeStart, 0),
    added: changes.reduce((sum, change) => sum + change.afterEnd - change.afterStart, 0),
  };
}

/** Rows to display, keeping `context` unchanged lines around each change. */
export function diffRows(diff: LineDiff, context = 3): DiffRow[] {
  const rows: DiffRow[] = [];
  let before = 0;
  let after = 0;
  const same = (until: number, isLast: boolean) => {
    const count = until - before;
    const head = rows.length ? context : 0;
    const tail = isLast ? 0 : context;
    if (count > head + tail + 1) {
      for (let index = 0; index < head; index += 1) push();
      rows.push({ kind: 'skipped', count: count - head - tail });
      before += count - head - tail;
      after += count - head - tail;
      for (let index = 0; index < tail; index += 1) push();
    } else for (let index = 0; index < count; index += 1) push();
  };
  const push = () => {
    rows.push({ kind: 'same', text: diff.before[before], before, after });
    before += 1;
    after += 1;
  };
  diff.changes.forEach((change, index) => {
    same(change.beforeStart, false);
    for (; before < change.beforeEnd; before += 1)
      rows.push({ kind: 'removed', text: diff.before[before], before, change: index });
    for (; after < change.afterEnd; after += 1)
      rows.push({ kind: 'added', text: diff.after[after], after, change: index });
  });
  if (diff.changes.length) same(diff.before.length, true);
  return rows;
}

/** The `after` text with one change undone (its lines taken from `before`). */
export function revertChange(diff: LineDiff, index: number) {
  const change = diff.changes[index];
  return [
    ...diff.after.slice(0, change.afterStart),
    ...diff.before.slice(change.beforeStart, change.beforeEnd),
    ...diff.after.slice(change.afterEnd),
  ].join('\n');
}
