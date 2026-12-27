import { getHeadings } from './headings';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';

/** Characters that would end or break a link label. */
export const escapeLabel = (text: string) => text.replace(/[\\[\]`*_<]/g, '\\$&');

/**
 * A nested list linking to the document's headings with GitHub-style anchors,
 * so it works in the preview, in exports, and on GitHub. Headings deeper than
 * `maxDepth` are left out; a single top-level title is skipped.
 */
export function tableOfContents(markdown: string, maxDepth = 3) {
  let headings = getHeadings(splitFrontMatter(markdown).body).filter(
    (heading) => heading.depth <= maxDepth,
  );
  const titles = headings.filter((heading) => heading.depth === 1);
  if (titles.length === 1 && headings[0] === titles[0] && headings.length > 1)
    headings = headings.slice(1);
  if (!headings.length) return '';
  const top = Math.min(...headings.map((heading) => heading.depth));
  return headings
    .map(
      (heading) =>
        `${'  '.repeat(heading.depth - top)}- [${escapeLabel(heading.text)}](#${heading.slug})`,
    )
    .join('\n');
}

const TOC_ITEM = /^\s*[-*+] \[(?:[^\]\\]|\\.)*\]\(#[^\s)]*\)\s*$/;

/**
 * Rebuilds the first table of contents in the document (a list whose items are
 * all links to `#anchors`, outside code). 'current' when nothing would change,
 * null when there is no table of contents.
 */
export function updateTableOfContents(markdown: string) {
  const lines = markdown.split('\n');
  let fence: string | null = null;
  let start = -1;
  let end = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(lines[index])?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      if (start >= 0) break;
      continue;
    }
    if (TOC_ITEM.test(lines[index])) {
      if (start < 0) start = index;
      end = index + 1;
    } else if (start >= 0) break;
  }
  if (start < 0) return null;
  const current = lines.slice(start, end).join('\n');
  const indent = /^\s*/.exec(lines[start])![0];
  const fresh = tableOfContents(markdown)
    .split('\n')
    .map((line) => indent + line)
    .join('\n');
  if (!fresh.trim() || fresh === current) return 'current' as const;
  const content = [...lines.slice(0, start), fresh, ...lines.slice(end)].join('\n');
  return { content, line: start + 1 };
}
