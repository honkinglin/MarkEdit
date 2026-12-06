import { EditorSelection } from '@codemirror/state';
import type { EditorState, TransactionSpec } from '@codemirror/state';

export interface InlineFormat {
  kind: 'inline';
  before: string;
  after: string;
  placeholder: string;
}
export interface BlockFormat {
  kind: 'block';
  /** Prefix for one line; ordered lists receive their item number. */
  prefix: (index: number) => string;
  /** Recognises the prefix this format adds, so applying it again removes it. */
  pattern: RegExp;
  placeholder: string;
}
export type Format = InlineFormat | BlockFormat;

/** Wraps the selection, or unwraps it when it is already wrapped. */
export function toggleInline(state: EditorState, format: InlineFormat): TransactionSpec {
  const { before, after, placeholder } = format;
  return state.changeByRange((range) => {
    const outerFrom = range.from - before.length;
    const outerTo = range.to + after.length;
    const wrapped =
      outerFrom >= 0 &&
      state.sliceDoc(outerFrom, range.from) === before &&
      state.sliceDoc(range.to, outerTo) === after &&
      // `*` inside `**bold**` is part of the bold marker, not an italic marker.
      !(
        before === '*' &&
        state.sliceDoc(outerFrom - 1, outerFrom) === '*' &&
        state.sliceDoc(outerTo, outerTo + 1) === '*'
      );
    if (wrapped)
      return {
        changes: [
          { from: outerFrom, to: range.from },
          { from: range.to, to: outerTo },
        ],
        range: EditorSelection.range(outerFrom, range.to - before.length),
      };
    const text = state.sliceDoc(range.from, range.to);
    // Markers stuck to surrounding whitespace do not render, so keep spaces outside.
    const lead = text.match(/^\s*/)![0];
    const trail = text.slice(lead.length).match(/\s*$/)![0];
    const inner = text.slice(lead.length, text.length - trail.length) || placeholder;
    const start = range.from + lead.length + before.length;
    return {
      changes: { from: range.from, to: range.to, insert: lead + before + inner + after + trail },
      range: EditorSelection.range(start, start + inner.length),
    };
  });
}

/** Adds a line prefix to every selected line, or removes it when all lines already have it. */
export function toggleBlock(state: EditorState, format: BlockFormat): TransactionSpec {
  const range = state.selection.main;
  const first = state.doc.lineAt(range.from);
  const last = state.doc.lineAt(range.to);
  const lines = [];
  for (let number = first.number; number <= last.number; number += 1)
    lines.push(state.doc.line(number));
  const content = lines.filter((line) => line.text.trim());
  const remove = content.length > 0 && content.every((line) => format.pattern.test(line.text));
  if (remove) {
    const changes = content.map((line) => ({
      from: line.from,
      to: line.from + line.text.match(format.pattern)![0].length,
    }));
    return {
      changes,
      selection: EditorSelection.single(range.anchor, range.head).map(state.changes(changes)),
    };
  }
  if (!content.length) {
    // Empty line: insert a prefixed placeholder and select it for typing.
    const prefix = format.prefix(0);
    return {
      changes: { from: first.from, to: last.to, insert: prefix + format.placeholder },
      selection: EditorSelection.range(
        first.from + prefix.length,
        first.from + prefix.length + format.placeholder.length,
      ),
    };
  }
  let index = 0;
  const changes = content.map((line) => {
    // Swap an existing list or heading marker instead of stacking another one.
    const existing = line.text.match(/^(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/)?.[0] ?? '';
    return { from: line.from, to: line.from + existing.length, insert: format.prefix(index++) };
  });
  const set = state.changes(changes);
  return {
    changes: set,
    selection: EditorSelection.range(
      set.mapPos(range.anchor === range.head ? range.head : range.from, 1),
      set.mapPos(range.anchor === range.head ? range.head : range.to, 1),
    ),
  };
}

export function applyFormat(state: EditorState, format: Format): TransactionSpec {
  return format.kind === 'inline' ? toggleInline(state, format) : toggleBlock(state, format);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const prefixFormat = (prefix: string, placeholder: string): BlockFormat => ({
  kind: 'block',
  prefix: () => prefix,
  pattern: new RegExp(`^${escape(prefix)}`),
  placeholder,
});
export const orderedListFormat = (placeholder: string): BlockFormat => ({
  kind: 'block',
  prefix: (index) => `${index + 1}. `,
  pattern: /^\d+[.)] /,
  placeholder,
});
