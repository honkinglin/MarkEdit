import { messagesFor } from '../i18n';
import type { EditorLocale } from '../i18n';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { remarkGfmParse, remarkMathParse } from './parsePlugins';
import { visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';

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

export interface HeadingAnchor {
  id: string;
  slug: string;
}

/** Unique anchors for a document's headings, given their texts in order. */
export function headingAnchors(texts: readonly string[], prefix = ''): HeadingAnchor[] {
  const used = new Set<string>();
  // Where to continue numbering, so many equal headings stay cheap.
  const suffixes = new Map<string, number>();
  const slugs = new Map<string, number>();
  return texts.map((text) => {
    const base =
      prefix +
      'heading-' +
      (text
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-') || 'section');
    let id = base;
    let suffix = suffixes.get(base) ?? 1;
    while (used.has(id)) id = `${base}-${suffix++}`;
    suffixes.set(base, suffix);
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
    return { id, slug };
  });
}

const parser = unified().use(remarkParse).use(remarkGfmParse).use(remarkMathParse);
export function getHeadings(value: string, prefix = '', locale: EditorLocale = 'en'): Heading[] {
  const messages = messagesFor(locale);
  const found: Omit<Heading, keyof HeadingAnchor>[] = [];
  visit(parser.parse(value), 'heading', (node) => {
    found.push({ text: toString(node), depth: node.depth, line: node.position?.start.line ?? 1 });
  });
  const anchors = headingAnchors(
    found.map((heading) => heading.text),
    prefix,
  );
  return found.map(({ text, depth, line }, index) => ({
    id: anchors[index].id,
    text: text || messages.untitled,
    depth,
    line,
    slug: anchors[index].slug,
  }));
}
