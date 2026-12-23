import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import type { ReactElement } from 'react';
import type { Element, Root as HastRoot } from 'hast';
import type { Definition, FootnoteDefinition, FootnoteReference, Root } from 'mdast';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import type { Components, Jsx } from 'hast-util-to-jsx-runtime';
import { urlAttributes } from 'html-url-attributes';
import { toString } from 'mdast-util-to-string';
import { defaultUrlTransform } from 'react-markdown';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { messagesFor } from '../i18n';
import type { EditorLocale } from '../i18n';
import type { HeadingAnchor } from './headings';
import { remarkAlerts, remarkSourceMap } from './markdown';
import { remarkGfmParse, remarkMathParse } from './parsePlugins';

/** Part of a document, parsed. Line numbers count from the start of the part. */
export interface ParsedPart {
  tree: HastRoot;
  /** Heading texts in source order, and the element of each (absent if not shown). */
  headings: string[];
  headingElements: (Element | undefined)[];
  /** Footnote references in order, and their links; numbers depend on the whole document. */
  references: FootnoteReference[];
  referenceElements: Element[];
  /** Footnotes written in this part. They are shown at the end of the document. */
  notes: FootnoteDefinition[];
  definitions: Definition[];
  /** Something here can only be shown correctly by parsing the document as a whole. */
  dependent: boolean;
}

const INDEX = 'data-heading-index';

/** Notes each heading's text; anchors depend on the whole document and come later. */
function remarkHeadingTexts() {
  return (tree: Root) => {
    let index = 0;
    visit(tree, 'heading', (node) => {
      node.data = {
        ...node.data,
        hProperties: {
          ...node.data?.hProperties,
          'data-heading-text': toString(node),
          [INDEX]: index++,
        },
      };
    });
  };
}

function createProcessor(locale: EditorLocale) {
  return unified()
    .use(remarkParse)
    .use(remarkGfmParse)
    .use(remarkMathParse)
    .use(remarkAlerts, { locale })
    .use(remarkHeadingTexts)
    .use(remarkSourceMap)
    .freeze();
}
function createConverter(locale: EditorLocale) {
  const messages = messagesFor(locale);
  return unified()
    .use(remarkRehype, {
      // Raw HTML is dropped below.
      allowDangerousHtml: true,
      footnoteLabel: messages.footnotes,
      footnoteBackLabel: (index: number) => messages.backToReference(index + 1),
    })
    .freeze();
}
const processors = new Map<
  EditorLocale,
  { parser: ReturnType<typeof createProcessor>; converter: ReturnType<typeof createConverter> }
>();
function processorsFor(locale: EditorLocale) {
  let found = processors.get(locale);
  if (!found) {
    found = { parser: createProcessor(locale), converter: createConverter(locale) };
    processors.set(locale, found);
  }
  return found;
}

/** Drops raw HTML, makes URLs safe, and collects what needs the whole document. */
function finish(tree: HastRoot, headingElements: (Element | undefined)[]) {
  const referenceElements: Element[] = [];
  visit(tree, (node, index, parent) => {
    if (node.type === 'raw' && parent && index !== undefined) {
      parent.children.splice(index, 1);
      return index;
    }
    if (node.type !== 'element') return;
    const { properties } = node;
    for (const name in urlAttributes) {
      if (!Object.hasOwn(urlAttributes, name) || !Object.hasOwn(properties, name)) continue;
      const tags = urlAttributes[name];
      if (tags === null || tags.includes(node.tagName))
        properties[name] = defaultUrlTransform(String(properties[name] || ''));
    }
    if (INDEX in properties) {
      headingElements[Number(properties[INDEX])] = node;
      delete properties[INDEX];
    }
    if (properties.dataFootnoteRef) referenceElements.push(node);
    // Code blocks carry their lines on the inner element; the block needs them too.
    if (node.tagName === 'pre' && node.position) {
      properties['data-source-line'] = node.position.start.line;
      properties['data-source-end'] = node.position.end.line;
    }
  });
  return referenceElements;
}

/**
 * Parses part of a document after its `preamble`, or a whole document if that is
 * null (footnotes are then numbered and listed right away).
 */
export function parsePart(source: string, before: string | null, locale: EditorLocale): ParsedPart {
  const { parser, converter } = processorsFor(locale);
  const shift = before ? before.split('\n').length - 1 : 0;
  let parsed = parser.parse((before ?? '') + source);
  if (shift) {
    visit(parsed, (node) => {
      if (!node.position) return;
      node.position.start.line -= shift;
      node.position.end.line -= shift;
    });
    parsed.children = parsed.children.filter(
      (node) => node.type === 'definition' || !node.position || node.position.start.line > 0,
    );
  }
  parsed = parser.runSync(parsed) as Root;
  const own: Pick<ParsedPart, 'references' | 'notes' | 'definitions' | 'dependent'> = {
    references: [],
    notes: [],
    definitions: [],
    dependent: false,
  };
  if (before !== null) {
    parsed.children = parsed.children.filter((node) => {
      if (node.type === 'definition') own.definitions.push(node);
      if (node.type !== 'footnoteDefinition') return true;
      own.notes.push(node);
      return false;
    });
    visit(parsed, 'footnoteReference', (node) => {
      own.references.push(node);
    });
    // Its anchor is numbered here but its element is shown elsewhere.
    for (const note of own.notes) visit(note, 'heading', () => void (own.dependent = true));
  }
  const headings: string[] = [];
  visit(parsed, 'heading', (node) => {
    headings.push(toString(node));
  });
  const tree = converter.runSync(parsed) as HastRoot;
  const headingElements: (Element | undefined)[] = headings.map(() => undefined);
  const referenceElements = finish(tree, headingElements);
  if (before !== null && referenceElements.length !== own.references.length) own.dependent = true;
  return { tree, headings, headingElements, referenceElements, ...own };
}

/**
 * Numbers the footnotes of a document parsed in parts. Returns the link of each
 * reference, in order, and the list of footnotes shown at the end.
 */
export function gatherNotes(
  parsed: readonly ParsedPart[],
  lines: readonly number[],
  locale: EditorLocale,
): { references: Element[]; list: ParsedPart | null } {
  const references = parsed.flatMap((part) => part.references);
  if (!references.length) return { references: [], list: null };
  const notes = parsed.flatMap((part, index) =>
    part.notes.map((note) => {
      const copy = structuredClone(note);
      visit(copy, (node) => {
        const line = lines[index];
        if (node.position) {
          node.position.start.line += line;
          node.position.end.line += line;
        }
        const properties = node.data?.hProperties;
        if (properties?.['data-source-line'] === undefined) return;
        properties['data-source-line'] = Number(properties['data-source-line']) + line;
        properties['data-source-end'] = Number(properties['data-source-end']) + line;
      });
      return copy;
    }),
  );
  // The usual conversion of a document with the same references does the numbering.
  const tree = processorsFor(locale).converter.runSync({
    type: 'root',
    children: [
      { type: 'paragraph', children: references },
      ...parsed.flatMap((part) => part.definitions),
      ...notes,
    ],
  } as Root) as HastRoot;
  const numbered = finish(tree, []).slice(0, references.length);
  const list = tree.children.filter(
    (node) => node.type === 'element' && node.properties.dataFootnotes,
  );
  return {
    references: numbered,
    list: list.length
      ? {
          tree: { type: 'root', children: list },
          headings: [],
          headingElements: [],
          references: [],
          referenceElements: [],
          notes: [],
          definitions: [],
          dependent: false,
        }
      : null,
  };
}

/** Turns a parsed part into React elements, numbering its lines from `line`. */
export function renderPart(
  part: ParsedPart,
  line: number,
  anchors: readonly HeadingAnchor[],
  components: Components,
  untitled: string,
  references: readonly Element[] = [],
): ReactElement {
  if (references.length)
    part.referenceElements.forEach((element, index) => {
      element.properties = references[index].properties;
      element.children = references[index].children;
    });
  part.headingElements.forEach((element, index) => {
    if (!element) return;
    element.properties.id = anchors[index].id;
    element.properties['data-slug'] = anchors[index].slug;
    element.properties['data-heading-text'] = part.headings[index] || untitled;
  });
  const shifted =
    (create: Jsx): Jsx =>
    (type, props, key) => {
      const start = props['data-source-line'];
      if (line && start !== undefined) {
        props['data-source-line'] = Number(start) + line;
        props['data-source-end'] = Number(props['data-source-end']) + line;
      }
      return create(type, props, key);
    };
  return toJsxRuntime(part.tree, {
    Fragment,
    components,
    ignoreInvalidStyle: true,
    jsx: shifted(jsx as Jsx),
    jsxs: shifted(jsxs as Jsx),
    passKeys: true,
    passNode: true,
  });
}
