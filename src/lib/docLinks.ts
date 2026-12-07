/**
 * Links between documents written as [[Name]] or [[Name|label]]. The preview
 * turns them into links to `#/doc/<id>`; the editor completes names after [[.
 */
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';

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

function replaceLinks(text: string, byName: Map<string, string>) {
  return text.replace(LINK, (match, target: string, label?: string) => {
    const id = byName.get(linkName(target));
    if (!id) return match;
    const text = (label ?? target).trim().replace(/([[\]\\])/g, '\\$1');
    return `[${text}](#/doc/${id})`;
  });
}

/** Rewrites resolvable [[links]] outside code; unknown names stay as written. Line count is kept. */
export function linkDocuments(markdown: string, documents: readonly Linkable[]) {
  if (!markdown.includes('[[')) return markdown;
  const byName = index(documents);
  if (byName.size === 0) return markdown;
  let fence: string | null = null;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (fence === null) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
        return line;
      }
      if (fence !== null || !line.includes('[[')) return line;
      // Leave inline code spans alone.
      return line
        .split(/(`+[^`]*?`+)/)
        .map((part, position) => (position % 2 ? part : replaceLinks(part, byName)))
        .join('');
    })
    .join('\n');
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
