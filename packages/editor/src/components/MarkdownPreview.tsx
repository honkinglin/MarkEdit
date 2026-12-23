import { messagesFor } from '../i18n';
import { Fragment, memo, useEffect, useId, useMemo, useRef } from 'react';
import type { ComponentProps, ReactElement } from 'react';
import type { Element } from 'hast';
import type { MarkdownPreviewProps } from '../types';
import type { EditorLocale } from '../i18n';
import type { Components } from 'react-markdown';
import { headingAnchors } from '../lib/headings';
import type { HeadingAnchor } from '../lib/headings';
import { parsePart, renderPart } from '../lib/renderMarkdown';
import type { ParsedPart } from '../lib/renderMarkdown';
import { matchParts, splitMarkdown } from '../lib/splitMarkdown';
import { splitFrontMatter } from '../lib/frontMatter';
import { CodeBlock } from './preview/CodeBlock';
import { MathFormula } from './preview/MathFormula';
import { MermaidBlock } from './preview/MermaidBlock';
import { PreviewImage } from './preview/PreviewImage';
import type { ResolveImage } from './preview/PreviewImage';

/** Scrolls the nearest scrolling ancestor only, never the page around the preview. */
function scrollWithin(target: HTMLElement) {
  let box = target.parentElement;
  while (box && box !== document.body) {
    const { overflowY } = getComputedStyle(box);
    if (/(auto|scroll)/.test(overflowY) && box.scrollHeight > box.clientHeight) break;
    box = box.parentElement;
  }
  if (!box || box === document.body) {
    target.scrollIntoView({ block: 'center' });
    return;
  }
  const offset = target.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollTo({
    top: box.scrollTop + offset - box.clientHeight / 3,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

interface SourceLines {
  'data-source-line'?: number;
  'data-source-end'?: number;
}
interface PartProps {
  parsed: ParsedPart;
  line: number;
  anchors: readonly HeadingAnchor[];
  components: Components;
  untitled: string;
}

function previewComponents(locale: EditorLocale, resolveImage?: ResolveImage): Components {
  const messages = messagesFor(locale);
  return {
    a({ node: _node, href, onClick, ...props }) {
      // Footnotes and other in-page links scroll within the preview; following them
      // would change the page's address (which a host app may use for routing).
      const local = typeof href === 'string' && /^#(?!\/)./.test(href);
      return (
        <a
          {...props}
          href={href}
          onClick={(event) => {
            onClick?.(event);
            if (!local || event.defaultPrevented) return;
            const id = decodeURIComponent(href.slice(1));
            const root = event.currentTarget.closest('.markdown-body');
            // GitHub-style heading anchors (#my-heading) work too, e.g. in a table of contents.
            const target =
              root?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`) ??
              root?.querySelector<HTMLElement>(`[data-slug="${CSS.escape(id)}"]`);
            if (!target) return;
            event.preventDefault();
            scrollWithin(target);
          }}
        />
      );
    },
    input({ node: _node, ...props }) {
      // Task list checkboxes have no label of their own; the item text follows them.
      if (props.type === 'checkbox')
        return (
          <input {...props} aria-label={props.checked ? messages.taskDone : messages.taskOpen} />
        );
      return <input {...props} />;
    },
    img({ node: _node, src, ...props }) {
      return (
        <PreviewImage
          {...props}
          src={typeof src === 'string' ? src : undefined}
          resolve={resolveImage}
        />
      );
    },
    pre({
      node,
      children,
      'data-source-line': line,
      'data-source-end': end,
      ...props
    }: ComponentProps<'pre'> & SourceLines & { node?: Element }) {
      const code = node?.children.find(
        (child) => child.type === 'element' && child.tagName === 'code',
      );
      if (!code || code.type !== 'element') return <pre {...props}>{children}</pre>;
      const source = code.children
        .map((child) => (child.type === 'text' ? child.value : ''))
        .join('')
        .replace(/\n$/, '');
      const classes = Array.isArray(code.properties.className) ? code.properties.className : [];
      const language = String(
        classes.find((name) => String(name).startsWith('language-')) ?? '',
      ).replace('language-', '');
      const messages = messagesFor(locale);
      return (
        <div data-source-line={line} data-source-end={end} className="preview-code-region">
          {language === 'mermaid' ? (
            <MermaidBlock source={source} locale={locale} />
          ) : language === 'flow' || language === 'seq' ? (
            <>
              <p className="render-error">{messages.unsupportedDiagram(language)}</p>
              <CodeBlock source={source} language="text" locale={locale} />
            </>
          ) : (
            <CodeBlock source={source} language={language} locale={locale} />
          )}
        </div>
      );
    },
    span({ node: _node, className, children, ...props }) {
      if (className?.includes('formula-source'))
        return (
          <span {...props}>
            <MathFormula
              source={String(children)}
              display={className.includes('formula-display')}
              locale={locale}
            />
          </span>
        );
      return (
        <span {...props} className={className}>
          {children}
        </span>
      );
    },
  };
}
/** One part of the document. Skipped entirely unless its own text, lines, or anchors change. */
const Part = memo(
  function Part({ parsed, line, anchors, components, untitled }: PartProps): ReactElement {
    return renderPart(parsed, line, anchors, components, untitled);
  },
  (before, after) =>
    before.parsed === after.parsed &&
    before.line === after.line &&
    before.components === after.components &&
    before.untitled === after.untitled &&
    before.anchors.every(
      ({ id, slug }, index) => id === after.anchors[index].id && slug === after.anchors[index].slug,
    ),
);

export const MarkdownPreview = memo(function MarkdownPreview({
  value,
  locale = 'en',
  theme = 'light',
  className = '',
  style,
  headingPrefix,
  onHeadings,
  resolveImage,
}: MarkdownPreviewProps) {
  const messages = messagesFor(locale);
  const article = useRef<HTMLElement>(null);
  const reported = useRef<{ value: string; prefix: string } | null>(null);
  const id = useId();
  const prefix = headingPrefix ?? `markedit-${id}-`;
  const components = useMemo(() => previewComponents(locale, resolveImage), [locale, resolveImage]);
  const { frontMatter, body } = useMemo(() => splitFrontMatter(value), [value]);
  const { parts, definitions } = useMemo(() => splitMarkdown(body), [body]);
  // Parsed parts by source. A long render that is interrupted finds its work here.
  const cache = useRef({ scope: '', parsed: new Map<string, ParsedPart>() });
  const scope = `${locale}\n${definitions}`;
  const parsed = useMemo(() => {
    if (cache.current.scope !== scope) cache.current = { scope, parsed: new Map() };
    const known = cache.current.parsed;
    return parts.map(({ source }) => {
      let part = known.get(source);
      if (!part) known.set(source, (part = parsePart(source, definitions, locale)));
      return part;
    });
  }, [parts, definitions, locale, scope]);
  const anchors = useMemo(() => {
    const all = headingAnchors(
      parsed.flatMap((part) => part.headings),
      prefix,
    );
    let from = 0;
    return parsed.map((part) => all.slice(from, (from += part.headings.length)));
  }, [parsed, prefix]);
  const shown = useRef<{ sources: string[]; keys: number[] }>({ sources: [], keys: [] });
  const sources = useMemo(() => parts.map((part) => part.source), [parts]);
  const keys = useMemo(() => matchParts(shown.current, sources), [sources]);
  useEffect(() => {
    shown.current = { sources, keys };
    // Keep only what is on screen.
    const known = cache.current.parsed;
    if (known.size > sources.length) {
      const current = new Set(sources);
      for (const source of known.keys()) if (!current.has(source)) known.delete(source);
    }
  }, [sources, keys]);
  useEffect(() => {
    if (!onHeadings || !article.current) {
      reported.current = null;
      return;
    }
    // Inline parent callbacks may set state. Only publish when the preview changes.
    if (reported.current?.value === value && reported.current.prefix === prefix) return;
    reported.current = { value, prefix };
    const nodes = article.current.querySelectorAll<HTMLElement>(
      'h1[data-heading-text],h2[data-heading-text],h3[data-heading-text],h4[data-heading-text],h5[data-heading-text],h6[data-heading-text]',
    );
    onHeadings(
      Array.from(nodes, (node) => ({
        id: node.id,
        text: node.dataset.headingText ?? '',
        depth: Number(node.tagName.slice(1)),
        line: Number(node.dataset.sourceLine ?? 1),
        slug: node.dataset.slug ?? '',
      })),
    );
  }, [value, prefix, onHeadings]);
  return (
    <div className={`markedit markedit-preview ${className}`} data-theme={theme} style={style}>
      <article ref={article} className="markdown-body" aria-label={messages.markdownPreview}>
        {frontMatter && (
          <dl className="front-matter" data-source-line={1} data-source-end={frontMatter.endLine}>
            {frontMatter.fields.length ? (
              frontMatter.fields.map(([key, field], index) => (
                <div key={index}>
                  <dt>{key}</dt>
                  <dd>{field}</dd>
                </div>
              ))
            ) : (
              <dd>{frontMatter.raw}</dd>
            )}
          </dl>
        )}
        {parts.map(({ line }, index) => (
          <Fragment key={keys[index]}>
            {index > 0 && '\n'}
            <Part
              parsed={parsed[index]}
              line={line}
              anchors={anchors[index]}
              components={components}
              untitled={messages.untitled}
            />
          </Fragment>
        ))}
      </article>
    </div>
  );
});
