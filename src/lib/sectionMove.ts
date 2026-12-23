import { getHeadings } from './headings';
import type { Heading } from './headings';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';
import { sectionEnd } from './sections';

/** The document's headings, with line numbers that count front matter. */
export function sectionHeadings(markdown: string): Heading[] {
  return getHeadings(splitFrontMatter(markdown).body);
}

/**
 * Moves the section that starts at heading `from` (the heading and everything
 * under it) to just before heading `to`, or to the end when `to` is the number
 * of headings. Resolves to the new text and the moved heading's new line, or
 * null when nothing would change.
 */
export function moveSection(markdown: string, from: number, to: number) {
  const headings = sectionHeadings(markdown);
  if (!headings[from] || to < 0 || to > headings.length) return null;
  const after = sectionEnd(headings, from);
  // Into itself, or to where it already is.
  if (to >= from && to <= after) return null;
  const lines = markdown.split('\n');
  const start = headings[from].line - 1;
  const end = after < headings.length ? headings[after].line - 1 : lines.length;
  const block = lines.slice(start, end);
  while (block.length && !block[block.length - 1].trim()) block.pop();
  const rest = [...lines.slice(0, start), ...lines.slice(end)];
  let line: number;
  if (to < headings.length) {
    const at = headings[to].line - 1 - (to > from ? end - start : 0);
    rest.splice(at, 0, ...block, '');
    line = at + 1;
  } else {
    trimEnd(rest);
    if (rest.length) rest.push('');
    line = rest.length + 1;
    rest.push(...block);
  }
  // The document ends as it did, with or without a final newline.
  trimEnd(rest);
  if (markdown.endsWith('\n')) rest.push('');
  return { content: rest.join('\n'), line };
}

function trimEnd(lines: string[]) {
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
}
