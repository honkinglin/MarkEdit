import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { remarkGfmParse, remarkMathParse } from './parsePlugins';
import { messagesFor } from '../i18n';
import type { EditorLocale } from '../i18n';
import type { Blockquote, Paragraph } from 'mdast';
import { remarkHeadings } from './headings';

export function remarkSourceMap() {
  return (tree: Root) => {
    visit(tree, (node) => {
      if (node.type === 'math' || node.type === 'inlineMath') {
        node.data = {
          ...node.data,
          hName: 'span',
          hProperties: {
            className: [
              'formula-source',
              node.type === 'math' ? 'formula-display' : 'formula-inline',
            ],
          },
          hChildren: [{ type: 'text', value: node.value }],
        };
      }
      if (
        node.position &&
        node.type !== 'root' &&
        node.type !== 'text' &&
        node.type !== 'inlineMath'
      ) {
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            'data-source-line': node.position.start.line,
            'data-source-end': node.position.end.line,
          },
        };
      }
    });
  };
}
const ALERTS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type AlertKind = (typeof ALERTS)[number];

/**
 * GitHub-style alerts: a quote starting with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`,
 * `[!WARNING]`, or `[!CAUTION]` becomes a titled callout.
 */
export function remarkAlerts(options: { locale?: EditorLocale } = {}) {
  const messages = messagesFor(options.locale);
  return (tree: Root) => {
    visit(tree, 'blockquote', (node: Blockquote) => {
      const first = node.children[0];
      if (first?.type !== 'paragraph') return;
      const text = first.children[0];
      if (text?.type !== 'text') return;
      const match = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i.exec(text.value);
      if (!match) return;
      const kind = match[1].toLowerCase() as AlertKind;
      text.value = text.value.slice(match[0].length);
      if (!text.value) first.children.shift();
      if (!first.children.length) node.children.shift();
      const title: Paragraph = {
        type: 'paragraph',
        children: [{ type: 'text', value: messages.alertTitles[kind] }],
        data: { hProperties: { className: ['markdown-alert-title'] } },
      };
      node.children.unshift(title);
      node.data = {
        ...node.data,
        hName: 'div',
        hProperties: {
          ...node.data?.hProperties,
          className: ['markdown-alert', `markdown-alert-${kind}`],
          role: 'note',
        },
      };
    });
  };
}

export interface FrontMatter {
  fields: [string, string][];
  /** Raw text, for front matter that is not simple `key: value` lines. */
  raw: string;
  /** Last line of the block (the closing `---`), counted from 1. */
  endLine: number;
}

const unquote = (value: string) => value.trim().replace(/^(['"])(.*)\1$/, '$2');

/**
 * Splits YAML front matter (`---` on the first line, closed by `---` or `...`)
 * from a document. Its lines become blank in `body` so line numbers still match
 * the source.
 */
export function splitFrontMatter(value: string): { frontMatter: FrontMatter | null; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)(?:^|\r?\n)(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(value);
  if (!match || match.index !== 0) return { frontMatter: null, body: value };
  const block = match[0];
  const raw = match[1];
  const fields: [string, string][] = [];
  for (const line of raw.split(/\r?\n/)) {
    const field = /^([^\s:#-][^:]*):(?:\s+(.*))?$/.exec(line);
    if (field) fields.push([field[1].trim(), unquote(field[2] ?? '')]);
    else if (/^\s+-\s+/.test(line) && fields.length) {
      const last = fields[fields.length - 1];
      const item = unquote(line.replace(/^\s+-\s+/, ''));
      last[1] = last[1] ? `${last[1]}, ${item}` : item;
    }
  }
  const lines = block.split(/\r?\n/).length - (/\n$/.test(block) ? 1 : 0);
  return {
    frontMatter: { fields, raw, endLine: lines },
    body: '\n'.repeat(lines) + value.slice(block.length),
  };
}

export const previewPlugins = [
  remarkGfmParse,
  remarkMathParse,
  remarkAlerts,
  remarkHeadings,
  remarkSourceMap,
];
