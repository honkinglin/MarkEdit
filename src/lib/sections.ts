import type { Heading } from './headings';

/** Index of the first heading after `index` that is not inside its section. */
export function sectionEnd(headings: Heading[], index: number) {
  let next = index + 1;
  while (next < headings.length && headings[next].depth > headings[index].depth) next += 1;
  return next;
}

/** Where moving heading `index` one place among its siblings would put it, or null. */
export function siblingTarget(headings: Heading[], index: number, direction: -1 | 1) {
  const depth = headings[index]?.depth;
  if (depth === undefined) return null;
  if (direction < 0) {
    for (let previous = index - 1; previous >= 0; previous -= 1) {
      if (headings[previous].depth < depth) return null;
      if (headings[previous].depth === depth) return previous;
    }
    return null;
  }
  const next = sectionEnd(headings, index);
  if (next >= headings.length || headings[next].depth < depth) return null;
  return sectionEnd(headings, next);
}
