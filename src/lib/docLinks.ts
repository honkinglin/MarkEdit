/**
 * Links between documents written as [[Name]], [[Name|label]], or [[Name#Heading]];
 * [[#Heading]] points within the document. The preview turns them into links to
 * `#/doc/<id>` or `#/doc/<id>/<heading>`; the editor completes names and headings.
 */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';
import { githubSlug } from '../../packages/editor/src/lib/slug';

export interface Linkable {
  id: string;
  name: string;
  deletedAt: number | null;
  /** Needed to complete headings. */
  content?: string;
}

const LINK = /\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/g;
/** A document name as written in a link: no extension, case and outer spaces ignored. */
export const linkName = (name: string) =>
  name
    .trim()
    .replace(/\.(md|markdown)$/i, '')
    .toLocaleLowerCase();
const displayName = (name: string) => name.trim().replace(/\.(md|markdown)$/i, '');

/** Document ids by link name; the first of equal names wins. */
export function indexDocuments(documents: readonly Linkable[]) {
  const byName = new Map<string, string>();
  for (const doc of documents)
    if (doc.deletedAt === null && !byName.has(linkName(doc.name)))
      byName.set(linkName(doc.name), doc.id);
  return byName;
}

/**
 * The ways to read a link's target, best first: all of it as a name (which may
 * contain #, as in `C# notes`), then a name and a heading.
 */
function readings(target: string) {
  const found = [{ name: target, heading: '' }];
  for (let at = target.lastIndexOf('#'); at > 0; at = target.lastIndexOf('#', at - 1)) {
    const heading = target.slice(at + 1).trim();
    if (heading) found.push({ name: target.slice(0, at), heading });
  }
  return found;
}
/** The document a link's target names, with the name and heading as written, or null. */
export function resolve(byName: ReadonlyMap<string, string>, target: string) {
  for (const { name, heading } of readings(target)) {
    const id = byName.get(linkName(name));
    if (id) return { id, name, heading };
  }
  return null;
}

/** `bar` is what separates the label: `\\|` inside a table. */
type LinkReplacer = (
  match: string,
  target: string,
  label: string | undefined,
  bar: string,
) => string;

/** Applies `replace` to the parts of each line outside code and math. */
export function mapProse(markdown: string, replace: (part: string) => string) {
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
      if (fence !== null || !line.includes('[')) return line;
      // Leave inline code and math spans alone.
      return line
        .split(/(`+[^`]*?`+|\$+[^$]+\$+)/)
        .map((part, position) => (position % 2 ? part : replace(part)))
        .join('');
    })
    .join('\n');
}

/**
 * Applies `replace` to every [[link]] outside code and math (`$[[a]]$` is a matrix).
 * `[[1]](url)`, `![[image]]`, and `\[[text]]` are not links. Line count is kept.
 */
export function mapLinks(markdown: string, replace: LinkReplacer) {
  if (!markdown.includes('[[')) return markdown;
  return mapProse(markdown, (part) =>
    part.replace(LINK, (match, target: string, label: string | undefined, at: number) => {
      if (part[at + match.length] === '(' || /[!\\]/.test(part[at - 1] ?? '')) return match;
      const escaped = label !== undefined && target.endsWith('\\');
      return replace(match, escaped ? target.slice(0, -1) : target, label, escaped ? '\\|' : '|');
    }),
  );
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
function encode(text: string) {
  try {
    return encodeURIComponent(text).replace(/\(/g, '%28').replace(/\)/g, '%29');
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
  const byName = indexDocuments(documents);
  const linked = mapLinks(text, (match, target, label) => {
    const show = (text: string) => (label ?? text).trim().replace(/([[\]\\])/g, '\\$1');
    if (target.trim().startsWith('#')) {
      const heading = target.trim().slice(1).trim();
      const slug = encode(githubSlug(heading));
      return slug ? `[${show(heading)}](#${slug})` : match;
    }
    const found = resolve(byName, target);
    if (found) {
      const heading = found.heading && encode(found.heading);
      const text = found.heading ? `${displayName(found.name)} › ${found.heading}` : target;
      return `[${show(text)}](#/doc/${found.id}${heading ? `/${heading}` : ''})`;
    }
    // Without a document to go by, a # between two words starts a heading.
    const name = displayName(target.replace(/(\S)#\S.*$/, '$1'));
    const href = hint && name && show(target) ? encode(name) : null;
    if (!hint || !href) return match;
    return `[${show(target)}](${NEW_DOCUMENT}${href} "${hint(name).replace(/(["\\])/g, '\\$1')}")`;
  });
  return markdown.slice(0, markdown.length - text.length) + linked;
}

/** Whether the Markdown links to a document called `name`. */
export function linksTo(markdown: string, name: string) {
  const wanted = linkName(name);
  if (!wanted || !markdown.includes('[[')) return false;
  let found = false;
  mapLinks(markdown, (match, target) => {
    if (readings(target).some(({ name }) => linkName(name) === wanted)) found = true;
    return match;
  });
  return found;
}

/** The link names (see `linkName`) the Markdown may point to, outside code. */
export function linkTargets(markdown: string) {
  const targets = new Set<string>();
  mapLinks(markdown, (match, target) => {
    for (const { name } of readings(target)) targets.add(linkName(name));
    return match;
  });
  return targets;
}

/** Points links to `from` at `to` instead; custom labels are kept. */
export function renameLinks(markdown: string, from: string, to: string) {
  const wanted = linkName(from);
  const target = displayName(to);
  let count = 0;
  const text = mapLinks(markdown, (match, written, label, bar) => {
    const reading = readings(written).find(({ name }) => linkName(name) === wanted);
    if (!reading) return match;
    count += 1;
    const heading = reading.heading && `#${reading.heading}`;
    return `[[${target}${heading}${label === undefined ? '' : bar + label}]]`;
  });
  return { text, count };
}

/** The headings of a document as links can name them, without inline formatting. */
export function headingNames(markdown: string) {
  const names: string[] = [];
  let fence = '';
  for (const line of splitFrontMatter(markdown).body.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = '';
      continue;
    }
    const heading = fence ? null : /^ {0,3}#{1,6}[ \t]+(.+)$/.exec(line);
    const name = heading?.[1]
      .replace(/[ \t]+#+[ \t]*$/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*`[\]|]|~~/g, '')
      .trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** The heading a link names: the whole text, or for `A#B` the last part. */
export function findHeading<T extends { slug: string }>(headings: readonly T[], target: string) {
  for (const text of [target, target.slice(target.lastIndexOf('#') + 1)]) {
    const slug = githubSlug(text.trim());
    const found = headings.find((heading) => heading.slug === slug);
    if (found) return found;
  }
  return undefined;
}

function option(label: string): Completion {
  return {
    label,
    type: 'text',
    apply: (view: EditorView, _completion: unknown, start: number, end: number) => {
      const closed = view.state.sliceDoc(end, end + 2) === ']]';
      const insert = closed ? label : `${label}]]`;
      view.dispatch({
        changes: { from: start, to: end, insert },
        selection: { anchor: start + label.length + 2 },
        userEvent: 'input.complete',
      });
    },
  };
}

/**
 * Completes document names after [[ and headings after [[Name# or [[#, closing the
 * link if the editor has not already.
 */
export function documentLinkCompletions(documents: () => readonly Linkable[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const before = context.matchBefore(/\[\[[^[\]\n|]*$/);
    if (!before) return null;
    const from = before.from + 2;
    const written = before.text.slice(2);
    const open = documents().filter((doc) => doc.deletedAt === null);
    const hash = written.indexOf('#');
    if (hash >= 0) {
      const byName = indexDocuments(open);
      // The name may contain # itself, so look for the longest one that exists.
      for (let at = written.lastIndexOf('#'); at >= hash; at = written.lastIndexOf('#', at - 1)) {
        const id = at ? byName.get(linkName(written.slice(0, at))) : undefined;
        const content = at
          ? open.find((doc) => doc.id === id)?.content
          : context.state.doc.toString();
        if (content !== undefined)
          return {
            from: from + at + 1,
            options: headingNames(content).map(option),
            validFor: /^[^[\]\n|]*$/,
          };
        if (at === 0) break;
      }
    }
    const seen = new Set<string>();
    const options = open.flatMap((doc) => {
      const label = displayName(doc.name);
      const key = label.toLocaleLowerCase();
      if (!label || seen.has(key)) return [];
      seen.add(key);
      return [option(label)];
    });
    // Typing # asks again, for headings.
    return { from, options, validFor: /^[^[\]\n|#]*$/ };
  };
}
