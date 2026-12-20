import { messagesFor } from '../i18n';
import type { EditorLocale } from '../i18n';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { remarkGfmParse, remarkMathParse } from './parsePlugins';
import { visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';
import type { Root } from 'mdast';

export interface Heading {
  id: string;
  text: string;
  depth: number;
  line: number;
  /** GitHub-style anchor (`#my-heading`), unique within the document. */
  slug: string;
}

/** GitHub's heading anchor: lower case, punctuation removed, each space a hyphen. */
export function githubSlug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

const parser = unified().use(remarkParse).use(remarkGfmParse).use(remarkMathParse);
export function annotateHeadings(tree: Root, prefix = '', locale: EditorLocale = 'en'): Heading[] {
  const messages = messagesFor(locale);
  const headings: Heading[] = [];
  const used = new Set<string>();
  const slugs = new Map<string, number>();
  visit(tree, 'heading', (node) => {
    const text = toString(node);
    const base =
      prefix +
      'heading-' +
      (text
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-') || 'section');
    let id = base;
    let suffix = 1;
    while (used.has(id)) id = `${base}-${suffix++}`;
    used.add(id);
    const plain = githubSlug(text);
    let slug = plain;
    // Like GitHub: repeats get -1, -2…, skipping any already taken.
    while (slugs.has(slug)) {
      const count = slugs.get(plain)! + 1;
      slugs.set(plain, count);
      slug = `${plain}-${count}`;
    }
    slugs.set(slug, 0);
    node.data = {
      ...node.data,
      hProperties: {
        ...node.data?.hProperties,
        id,
        'data-heading-text': text || messages.untitled,
        'data-slug': slug,
      },
    };
    headings.push({
      id,
      text: text || messages.untitled,
      depth: node.depth,
      line: node.position?.start.line ?? 1,
      slug,
    });
  });
  return headings;
}
export function getHeadings(value: string, prefix = '', locale: EditorLocale = 'en') {
  return annotateHeadings(parser.parse(value), prefix, locale);
}
export function remarkHeadings(options?: { prefix?: string; locale?: EditorLocale }) {
  return (tree: Root) => {
    annotateHeadings(tree, options?.prefix, options?.locale);
  };
}
