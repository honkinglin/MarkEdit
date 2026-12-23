import { messagesFor } from '../i18n';
import { memo, useEffect, useId, useMemo, useRef } from 'react';
import type { MarkdownPreviewProps } from '../types';
import type { EditorLocale } from '../i18n';
import { remarkHeadings } from '../lib/headings';
import type { PluggableList } from 'unified';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import { previewPlugins, remarkAlerts } from '../lib/markdown';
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
    pre({ node, children, ...props }) {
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
        <div
          data-source-line={node?.position?.start.line}
          data-source-end={node?.position?.end.line}
          className="preview-code-region"
        >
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
  const plugins = useMemo<PluggableList>(
    () =>
      previewPlugins.map((plugin) =>
        plugin === remarkHeadings
          ? [remarkHeadings, { prefix, locale }]
          : plugin === remarkAlerts
            ? [remarkAlerts, { locale }]
            : plugin,
      ),
    [prefix, locale],
  );
  const components = useMemo(() => previewComponents(locale, resolveImage), [locale, resolveImage]);
  const { frontMatter, body } = useMemo(() => splitFrontMatter(value), [value]);
  const rehypeOptions = useMemo(
    () => ({
      footnoteLabel: messages.footnotes,
      footnoteBackLabel: (index: number) => messages.backToReference(index + 1),
    }),
    [messages],
  );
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
        <Markdown
          remarkPlugins={plugins}
          remarkRehypeOptions={rehypeOptions}
          components={components}
          skipHtml
        >
          {body}
        </Markdown>
      </article>
    </div>
  );
});
