import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import type { ReactElement } from 'react';
import type { Element, Root as HastRoot } from 'hast';
import type { Root } from 'mdast';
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
  const messages = messagesFor(locale);
  return unified()
    .use(remarkParse)
    .use(remarkGfmParse)
    .use(remarkMathParse)
    .use(remarkAlerts, { locale })
    .use(remarkHeadingTexts)
    .use(remarkSourceMap)
    .use(remarkRehype, {
      // Raw HTML is dropped below.
      allowDangerousHtml: true,
      footnoteLabel: messages.footnotes,
      footnoteBackLabel: (index: number) => messages.backToReference(index + 1),
    })
    .freeze();
}
const processors = new Map<EditorLocale, ReturnType<typeof createProcessor>>();

/** Parses `source`; `definitions` are link definitions from elsewhere in the document. */
export function parsePart(source: string, definitions: string, locale: EditorLocale): ParsedPart {
  let processor = processors.get(locale);
  if (!processor) processors.set(locale, (processor = createProcessor(locale)));
  // Placed first because the first definition of a name wins.
  const before = definitions ? `${definitions}\n\n` : '';
  const shift = before ? before.split('\n').length - 1 : 0;
  const parsed = processor.parse(before + source);
  if (shift)
    visit(parsed, (node) => {
      if (!node.position) return;
      node.position.start.line -= shift;
      node.position.end.line -= shift;
    });
  const tree = processor.runSync(parsed) as HastRoot;
  const headings: string[] = [];
  visit(parsed, 'heading', (node) => {
    headings.push(toString(node));
  });
  const headingElements: (Element | undefined)[] = headings.map(() => undefined);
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
    // Code blocks carry their lines on the inner element; the block needs them too.
    if (node.tagName === 'pre' && node.position) {
      properties['data-source-line'] = node.position.start.line;
      properties['data-source-end'] = node.position.end.line;
    }
  });
  return { tree, headings, headingElements };
}

/** Turns a parsed part into React elements, numbering its lines from `line`. */
export function renderPart(
  part: ParsedPart,
  line: number,
  anchors: readonly HeadingAnchor[],
  components: Components,
  untitled: string,
): ReactElement {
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
