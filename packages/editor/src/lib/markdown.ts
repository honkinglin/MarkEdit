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

export const previewPlugins = [
  remarkGfmParse,
  remarkMathParse,
  remarkAlerts,
  remarkHeadings,
  remarkSourceMap,
];
