/**
 * Links between documents written as [[Name]] or [[Name|label]]. The preview
 * turns them into links to `#/doc/<id>`; the editor completes names after [[.
 */
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';

export interface Linkable {
  id: string;
  name: string;
  deletedAt: number | null;
}

const LINK = /\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/g;
/** A document name as written in a link: no extension, case and outer spaces ignored. */
export const linkName = (name: string) =>
  name
    .trim()
    .replace(/\.(md|markdown)$/i, '')
    .toLocaleLowerCase();
const displayName = (name: string) => name.trim().replace(/\.(md|markdown)$/i, '');

function index(documents: readonly Linkable[]) {
  const byName = new Map<string, string>();
  for (const doc of documents)
    if (doc.deletedAt === null && !byName.has(linkName(doc.name)))
      byName.set(linkName(doc.name), doc.id);
  return byName;
}

type LinkReplacer = (match: string, target: string, label: string | undefined) => string;

/**
 * Applies `replace` to every [[link]] outside code and math (`$[[a]]$` is a matrix).
 * `[[1]](url)`, `![[image]]`, and `\[[text]]` are not links. Line count is kept.
 */
function mapLinks(markdown: string, replace: LinkReplacer) {
  if (!markdown.includes('[[')) return markdown;
  let fence: string | null = null;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s{0,3}(`{3,}|~{3,}|\${2,}(?=[^$]*$))/.exec(line)?.[1];
      if (marker) {
        if (fence === null) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
        return line;
      }
      if (fence !== null || !line.includes('[[')) return line;
      // Leave inline code and math spans alone.
      return line
        .split(/(`+[^`]*?`+|\$+[^$]+\$+)/)
        .map((part, position) =>
          position % 2
            ? part
            : part.replace(LINK, (match, target: string, label: string | undefined, at: number) =>
                part[at + match.length] === '(' || /[!\\]/.test(part[at - 1] ?? '')
                  ? match
                  : replace(match, target, label),
              ),
        )
        .join('');
    })
    .join('\n');
}

const NEW_DOCUMENT = '#/new/';
/** The name in a link made for a document that does not exist yet, or null. */
export function newDocumentName(href: string | null | undefined) {
  if (!href?.startsWith(NEW_DOCUMENT)) return null;
  try {
    return displayName(decodeURIComponent(href.slice(NEW_DOCUMENT.length))) || null;
  } catch {
    return null;
  }
}
function newDocumentHref(name: string) {
  try {
    const encoded = encodeURIComponent(name).replace(/\(/g, '%28').replace(/\)/g, '%29');
    return NEW_DOCUMENT + encoded;
  } catch {
    // Half of a surrogate pair cannot be written in a URL.
    return null;
  }
}

/**
 * Rewrites [[links]] outside code and front matter. Names without a document stay
 * as written, or, given `hint` (a tooltip for the name), become links the app
 * handles by creating the document. Line count is kept.
 */
export function linkDocuments(
  markdown: string,
  documents: readonly Linkable[],
  hint?: (name: string) => string,
) {
  if (!markdown.includes('[[')) return markdown;
  const { frontMatter, body } = splitFrontMatter(markdown);
  // The body starts with one blank line for each front matter line.
  const text = frontMatter ? body.slice(frontMatter.endLine) : markdown;
  const byName = index(documents);
  const linked = mapLinks(text, (match, target, label) => {
    const shown = (label ?? target).trim().replace(/([[\]\\])/g, '\\$1');
    const id = byName.get(linkName(target));
    if (id) return `[${shown}](#/doc/${id})`;
    const name = displayName(target);
    const href = hint && name && shown ? newDocumentHref(name) : null;
    if (!hint || !href) return match;
    return `[${shown}](${href} "${hint(name).replace(/(["\\])/g, '\\$1')}")`;
  });
  return markdown.slice(0, markdown.length - text.length) + linked;
}

/** Whether the Markdown links to a document called `name`. */
export function linksTo(markdown: string, name: string) {
  const wanted = linkName(name);
  if (!wanted || !markdown.includes('[[')) return false;
  let found = false;
  mapLinks(markdown, (match, target) => {
    if (linkName(target) === wanted) found = true;
    return match;
  });
  return found;
}

/** The link names (see `linkName`) the Markdown points to, outside code. */
export function linkTargets(markdown: string) {
  const targets = new Set<string>();
  mapLinks(markdown, (match, target) => {
    targets.add(linkName(target));
    return match;
  });
  return targets;
}

/** Points links to `from` at `to` instead; custom labels are kept. */
export function renameLinks(markdown: string, from: string, to: string) {
  const wanted = linkName(from);
  const target = displayName(to);
  let count = 0;
  const text = mapLinks(markdown, (match, written, label) => {
    if (linkName(written) !== wanted) return match;
    count += 1;
    return label === undefined ? `[[${target}]]` : `[[${target}|${label}]]`;
  });
  return { text, count };
}

/** Completes document names after [[, closing the link if the editor has not already. */
export function documentLinkCompletions(documents: () => readonly Linkable[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const before = context.matchBefore(/\[\[[^[\]\n|]*$/);
    if (!before) return null;
    const from = before.from + 2;
    const seen = new Set<string>();
    const options = documents()
      .filter((doc) => doc.deletedAt === null)
      .flatMap((doc) => {
        const label = displayName(doc.name);
        const key = label.toLocaleLowerCase();
        if (!label || seen.has(key)) return [];
        seen.add(key);
        return [
          {
            label,
            type: 'text',
            apply: (
              view: import('@codemirror/view').EditorView,
              _completion: unknown,
              start: number,
              end: number,
            ) => {
              const closed = view.state.sliceDoc(end, end + 2) === ']]';
              const insert = closed ? label : `${label}]]`;
              view.dispatch({
                changes: { from: start, to: end, insert },
                selection: { anchor: start + label.length + 2 },
                userEvent: 'input.complete',
              });
            },
          },
        ];
      });
    return { from, options, validFor: /^[^[\]\n|]*$/ };
  };
}
