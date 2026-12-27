/** Renames a heading and keeps the links to it working. Loaded when first used. */
import { githubSlug } from '../../packages/editor/src/lib/slug';
import {
  findHeading,
  indexDocuments,
  linkDocuments,
  mapLinks,
  mapProse,
  resolve,
} from './docLinks';
import type { Linkable } from './docLinks';
import type { Heading } from './headings';
import { sectionHeadings } from './sectionMove';
import { escapeLabel } from './toc';

type Library = readonly (Linkable & { content: string })[];

// Quote and list markers before the heading, then the #s, then any closing #s.
const ATX = /^((?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*#{1,6}[ \t]+)(.*?)((?:[ \t]+#+)?[ \t]*)$/;
const UNDERLINED = /^((?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*)(.*?)([ \t]*)$/;

/** The headings as the preview shows them, with [[links]] in them resolved. */
const shownHeadings = (markdown: string, library: Library) =>
  sectionHeadings(linkDocuments(markdown, library));

function headingParts(markdown: string, line: number) {
  const lines = markdown.split('\n');
  const written = lines[line - 1] ?? '';
  const parts =
    ATX.exec(written) ??
    (/^[ \t>]*(?:=+|-+)[ \t]*$/.test(lines[line] ?? '') ? UNDERLINED.exec(written) : null);
  return parts && { lines, before: parts[1], text: parts[2], after: parts[3] };
}

/** The Markdown of a heading without its markers, or null if it spans several lines. */
export function headingSource(markdown: string, line: number) {
  return headingParts(markdown, line)?.text ?? null;
}

interface Target {
  /** Position of the heading in the renamed document. */
  index: number;
}

/**
 * Passes every link to one of `headings` (those of document `id`) to `write`,
 * which returns its replacement or null to leave it.
 */
function mapHeadingLinks(
  markdown: string,
  here: boolean,
  id: string,
  headings: readonly Heading[],
  byName: ReadonlyMap<string, string>,
  write: {
    /** The heading as written in a [[link]]. */
    name: (target: Target) => string | null;
    /** The anchor and, given the current label, the label of a Markdown link. */
    anchor: (target: Target, label: string | null) => { slug: string; label: string } | null;
  },
) {
  let count = 0;
  let text = mapLinks(markdown, (match, written, label, bar) => {
    const own = written.trim().startsWith('#');
    if (own && !here) return match;
    const found = own ? null : resolve(byName, written);
    if (!own && (found?.id !== id || !found.heading)) return match;
    const heading = own ? written.trim().slice(1).trim() : found!.heading;
    const slug = githubSlug(heading);
    if (!slug) return match;
    const target = own
      ? headings.find((candidate) => candidate.slug === slug)
      : findHeading(headings, heading);
    const name = target && write.name({ index: headings.indexOf(target) });
    if (!name) return match;
    const next = `[[${found?.name ?? ''}#${name}${label === undefined ? '' : bar + label}]]`;
    if (next !== match) count += 1;
    return next;
  });
  if (here && text.includes('#'))
    text = mapProse(text, (part) =>
      part.replace(
        /(\[(?:[^[\]\\]|\\.)*)?(\]\(|\]:[ \t]*)#([^\s)]+)/g,
        (match, open: string | undefined, middle: string, written: string) => {
          let slug = written;
          try {
            slug = decodeURIComponent(written);
          } catch {
            // Not encoded.
          }
          const index = headings.findIndex((heading) => heading.slug === slug);
          const label = open === undefined ? null : open.slice(1);
          const next = index < 0 ? null : write.anchor({ index }, label);
          if (!next) return match;
          const result = `${open === undefined ? '' : `[${next.label}`}${middle}#${next.slug}`;
          if (result !== match) count += 1;
          return result;
        },
      ),
    );
  return { text, count };
}

/** How many links point to the heading at `index` of document `id`, and from how many documents. */
export function headingLinks(library: Library, id: string, index: number) {
  const headings = shownHeadings(library.find((doc) => doc.id === id)?.content ?? '', library);
  const byName = indexDocuments(library);
  let links = 0;
  let documents = 0;
  for (const doc of library) {
    if (doc.deletedAt !== null) continue;
    let found = 0;
    const tally = (target: Target) => {
      if (target.index === index) found += 1;
      return null;
    };
    mapHeadingLinks(doc.content, doc.id === id, id, headings, byName, {
      name: tally,
      anchor: tally,
    });
    links += found;
    if (found) documents += 1;
  }
  return { links, documents };
}

/**
 * Renames the heading at `index` of document `id`. Resolves to a function that
 * updates one document: the renamed one itself, or the links in another. Headings
 * whose anchor changes with it (`#notes-1` when a second “Notes” becomes the only
 * one) keep their links too. Null when the text would not stay the same heading.
 */
export function renameHeading(library: Library, id: string, index: number, text: string) {
  const markdown = library.find((doc) => doc.id === id)?.content ?? '';
  const before = shownHeadings(markdown, library);
  const parts = before[index] && headingParts(markdown, before[index].line);
  // Trailing #s after a space would be read as closing the heading.
  const wanted = text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/( )(#+)$/, '$1\\$2');
  if (!parts || !wanted) return null;
  parts.lines[before[index].line - 1] = parts.before + wanted + parts.after;
  const renamed = parts.lines.join('\n');
  const after = shownHeadings(renamed, library);
  if (
    after.length !== before.length ||
    after.some(
      (heading, at) => heading.depth !== before[at].depth || heading.line !== before[at].line,
    )
  )
    return null;

  const byName = indexDocuments(library);
  const changed = (at: number) => at === index || after[at].slug !== before[at].slug;
  const write = {
    name: ({ index: at }: Target) => {
      const { slug, text } = after[at];
      if (!changed(at) || !slug) return null;
      // A repeated heading, or one with characters a link cannot hold, goes by its anchor.
      const name = text.trim();
      return /[[\]|`$\\\n]/.test(name) || githubSlug(name) !== slug ? slug : name;
    },
    anchor: ({ index: at }: Target, label: string | null) => {
      const { slug, text } = after[at];
      if (!changed(at) || !slug) return null;
      // A table of contents shows the heading itself.
      const same = label === escapeLabel(before[at].text);
      return { slug, label: same ? escapeLabel(text) : (label ?? '') };
    },
  };
  return {
    heading: after[index].text,
    update: (doc: { id: string; content: string }) =>
      doc.id === id
        ? mapHeadingLinks(renamed, true, id, before, byName, write)
        : mapHeadingLinks(doc.content, false, id, before, byName, write),
  };
}
