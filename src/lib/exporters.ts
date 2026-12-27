import { assetDataUrl, assetPaths, getAsset, isAssetPath } from './assets';
import { createZip } from './zip';
import { relativeAssets } from './assets';
import DOMPurify from 'dompurify';

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );

/**
 * Copies the rendered preview and strips editor-only markup: copy buttons, source
 * line attributes, and KaTeX's visual HTML (the MathML copy renders without CSS).
 * Local images become data URLs so the result is self-contained.
 */
export async function cleanPreview(article: HTMLElement): Promise<HTMLElement> {
  const clone = article.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('.code-caption button, .katex-html, .diagram-loading')
    .forEach((node) => node.remove());
  clone.querySelectorAll('.katex-mathml').forEach((node) => node.replaceWith(...node.childNodes));
  clone.querySelectorAll('annotation').forEach((node) => node.remove());
  // The attribute shows how a task was first rendered, not its present state.
  clone.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((box) => {
    box.toggleAttribute('checked', box.checked);
    box.setAttribute('disabled', '');
    box.removeAttribute('aria-label');
  });
  // Links between documents only work inside the app; keep their text.
  clone.querySelectorAll('a[href^="#/"]').forEach((link) => link.replaceWith(...link.childNodes));
  // GitHub-style anchors (#my-heading) point at the heading's own id in the export.
  const ids = new Set(Array.from(clone.querySelectorAll('[id]'), (node) => node.id));
  const slugs = new Map(
    Array.from(clone.querySelectorAll<HTMLElement>('[data-slug]'), (node) => [
      node.dataset.slug!,
      node.id,
    ]),
  );
  clone.querySelectorAll('a[href^="#"]').forEach((link) => {
    let slug = link.getAttribute('href')!.slice(1);
    try {
      slug = decodeURIComponent(slug);
    } catch {
      return;
    }
    const id = slugs.get(slug);
    if (id && !ids.has(slug)) link.setAttribute('href', `#${id}`);
  });
  clone
    .querySelectorAll('[data-source-line], [data-source-end], [data-heading-text], [data-slug]')
    .forEach((node) => {
      node.removeAttribute('data-source-line');
      node.removeAttribute('data-source-end');
      node.removeAttribute('data-heading-text');
      node.removeAttribute('data-slug');
    });
  await Promise.all(
    Array.from(clone.querySelectorAll('img'), async (image) => {
      const source = image.dataset.source ?? image.getAttribute('src') ?? '';
      image.removeAttribute('data-source');
      image.removeAttribute('loading');
      image.setAttribute(
        'src',
        isAssetPath(source) ? ((await assetDataUrl(source)) ?? source) : source,
      );
    }),
  );
  return clone;
}

const EXPORT_CSS = `
:root { color-scheme: light; }
body { margin: 0; background: #fff; color: #293932; font: 16px/1.75 -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, 'Noto Sans SC', 'PingFang SC', sans-serif; }
.markdown-body { max-width: 760px; margin: 0 auto; padding: 48px 24px 80px; overflow-wrap: anywhere; }
.markdown-body > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { line-height: 1.35; margin: 1.6em 0 0.6em; letter-spacing: -0.01em; }
h1 { font-size: 2em; } h2 { font-size: 1.45em; padding-bottom: 0.25em; border-bottom: 1px solid #e6e9e3; } h3 { font-size: 1.2em; }
p, ul, ol, blockquote, table, pre, .code-block, .mermaid-block { margin: 0 0 1em; }
a { color: #326c52; text-underline-offset: 3px; }
strong { font-weight: 600; }
blockquote { margin-left: 0; padding: 2px 16px; border-left: 3px solid #91ab8c; background: #fbfbf9; color: #5f6b62; }
ul, ol { padding-left: 1.5em; } li { margin: 0.2em 0; }
.contains-task-list { list-style: none; padding-left: 0.2em; }
input[type='checkbox'] { margin-right: 0.5em; accent-color: #527c58; }
code { font-family: SFMono-Regular, Consolas, 'Liberation Mono', monospace; font-size: 0.88em; }
:not(pre) > code { background: #f1f3ef; padding: 2px 5px; border-radius: 4px; }
pre { background: #f6f7f4; border: 1px solid #e6e9e3; border-radius: 7px; padding: 14px 16px; overflow: auto; line-height: 1.6; font-size: 14px; }
.code-block { border: 1px solid #e6e9e3; border-radius: 7px; overflow: hidden; }
.code-block pre { margin: 0; border: 0; border-radius: 0; }
.code-caption { padding: 4px 12px; background: #f3f4ef; color: #626964; font-size: 12px; border-bottom: 1px solid #e6e9e3; }
table { border-collapse: collapse; width: 100%; font-size: 0.95em; }
th, td { border: 1px solid #e6e9e3; padding: 7px 12px; text-align: left; }
th { background: #fbfbf9; }
img { max-width: 100%; height: auto; }
hr { border: 0; border-top: 1px solid #e6e9e3; margin: 2em 0; }
.mermaid-block svg { display: block; max-width: 100%; height: auto; margin: auto; }
.formula-block { display: block; overflow-x: auto; text-align: center; }
math[display='block'] { margin: 0.6em 0; }
.render-error { border-left: 3px solid #b68b42; background: #f3f4ef; padding: 8px 12px; }
.markdown-alert { margin: 0 0 1em; padding: 6px 16px; border-left: 3px solid #2f6aa8; background: #fbfbf9; }
.markdown-alert-title { font-weight: 600; margin: 0.2em 0 0.4em; color: #2f6aa8; }
.markdown-alert-tip { border-color: #2c7250; } .markdown-alert-tip .markdown-alert-title { color: #2c7250; }
.markdown-alert-important { border-color: #7a4fb0; } .markdown-alert-important .markdown-alert-title { color: #7a4fb0; }
.markdown-alert-warning { border-color: #8a5d00; } .markdown-alert-warning .markdown-alert-title { color: #8a5d00; }
.markdown-alert-caution { border-color: #b14a2c; } .markdown-alert-caution .markdown-alert-title { color: #b14a2c; }
.front-matter { display: grid; grid-template-columns: max-content 1fr; gap: 2px 16px; padding: 8px 14px; border: 1px solid #e6e9e3; border-radius: 7px; font-size: 0.9em; }
.front-matter > div { display: contents; } .front-matter dt { color: #626964; } .front-matter dd { margin: 0; }
.footnotes { margin-top: 2.5em; border-top: 1px solid #e6e9e3; font-size: 0.9em; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-meta, .hljs-section, .hljs-deletion { color: #8054a3; }
.hljs-string, .hljs-regexp, .hljs-attr, .hljs-addition, .hljs-selector-class, .hljs-selector-id { color: #2c7250; }
.hljs-title, .hljs-function, .hljs-built_in, .hljs-type, .hljs-name, .hljs-attribute, .hljs-variable { color: #286d9c; }
.hljs-number, .hljs-symbol { color: #b26432; }
.hljs-comment, .hljs-quote { color: #828b80; font-style: italic; }
@media print {
  .markdown-body { max-width: none; padding: 0; }
  pre, .code-block, .mermaid-block, img, table, blockquote { break-inside: avoid; }
  h1, h2, h3 { break-after: avoid; }
}
@page { margin: 18mm 16mm; }
`;

export function htmlDocument(body: string, title: string) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="MarkEdit">
<title>${escapeHtml(title)}</title>
<style>${EXPORT_CSS}</style>
</head>
<body>
<article class="markdown-body">
${body}
</article>
</body>
</html>
`;
}

export async function exportHtml(article: HTMLElement, title: string) {
  return htmlDocument((await cleanPreview(article)).innerHTML, title);
}

/** Prints an HTML document from a hidden frame so only the article reaches the PDF. */
export function printHtml(html: string, title: string) {
  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // No scripts: the frame only needs to print. Same origin lets us wait for images.
    frame.setAttribute('sandbox', 'allow-modals allow-same-origin');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
    const previousTitle = document.title;
    const cleanup = () => {
      document.title = previousTitle;
      frame.remove();
    };
    frame.onload = () => {
      const target = frame.contentWindow;
      if (!target) {
        cleanup();
        reject(new Error('Print frame unavailable'));
        return;
      }
      // Browsers name the PDF after the top-level title.
      document.title = title;
      target.addEventListener('afterprint', () => setTimeout(cleanup, 100), { once: true });
      // Let images decode before the print dialog snapshots the page.
      void Promise.all(
        Array.from(target.document.images, (image) => image.decode().catch(() => undefined)),
      ).then(() => {
        target.focus();
        target.print();
        // Some browsers never fire afterprint for frames; clean up later regardless.
        setTimeout(cleanup, 60_000);
        resolve();
      });
    };
    frame.srcdoc = html;
    document.body.append(frame);
  });
}

/** Inline styles for pasting into editors that drop stylesheets (mail, docs, blog editors). */
const INLINE_STYLES: [string, string][] = [
  ['h1', 'font-size:1.8em;line-height:1.35;margin:1.2em 0 0.6em;font-weight:700'],
  [
    'h2',
    'font-size:1.4em;line-height:1.35;margin:1.2em 0 0.6em;font-weight:700;padding-bottom:0.2em;border-bottom:1px solid #e6e9e3',
  ],
  ['h3', 'font-size:1.2em;line-height:1.35;margin:1.1em 0 0.5em;font-weight:700'],
  ['h4, h5, h6', 'font-size:1em;margin:1em 0 0.5em;font-weight:700'],
  ['p', 'margin:0 0 1em;line-height:1.75'],
  ['a', 'color:#326c52'],
  [
    'blockquote',
    'margin:0 0 1em;padding:2px 16px;border-left:3px solid #91ab8c;background:#fbfbf9;color:#5f6b62',
  ],
  ['ul, ol', 'margin:0 0 1em;padding-left:1.5em'],
  ['li', 'margin:0.2em 0;line-height:1.75'],
  [
    'pre',
    'margin:0 0 1em;padding:14px 16px;background:#f6f7f4;border:1px solid #e6e9e3;border-radius:6px;overflow:auto;line-height:1.6;font-size:13px;font-family:SFMono-Regular,Consolas,monospace;white-space:pre',
  ],
  ['pre code', 'font-family:inherit;font-size:inherit;background:none;padding:0'],
  [
    ':not(pre) > code',
    'background:#f1f3ef;padding:2px 5px;border-radius:4px;font-family:SFMono-Regular,Consolas,monospace;font-size:0.88em',
  ],
  ['.code-caption', 'display:none'],
  ['table', 'border-collapse:collapse;width:100%;margin:0 0 1em'],
  ['th, td', 'border:1px solid #dfe3dc;padding:6px 10px;text-align:left'],
  ['th', 'background:#f6f7f4;font-weight:600'],
  ['img', 'max-width:100%;height:auto'],
  ['hr', 'border:0;border-top:1px solid #e6e9e3;margin:2em 0'],
  [
    '.hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-meta, .hljs-section, .hljs-deletion',
    'color:#8054a3',
  ],
  [
    '.hljs-string, .hljs-regexp, .hljs-attr, .hljs-addition, .hljs-selector-class, .hljs-selector-id',
    'color:#2c7250',
  ],
  [
    '.hljs-title, .hljs-function, .hljs-built_in, .hljs-type, .hljs-name, .hljs-attribute, .hljs-variable',
    'color:#286d9c',
  ],
  ['.hljs-number, .hljs-symbol', 'color:#b26432'],
  ['.hljs-comment, .hljs-quote', 'color:#828b80;font-style:italic'],
];
export async function richTextHtml(article: HTMLElement) {
  const clone = await cleanPreview(article);
  for (const [selector, style] of INLINE_STYLES)
    clone.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      node.setAttribute('style', `${node.getAttribute('style') ?? ''};${style}`.replace(/^;/, ''));
    });
  clone.querySelectorAll('.code-caption').forEach((node) => node.remove());
  return `<div style="color:#293932;font-size:15px;line-height:1.75">${clone.innerHTML}</div>`;
}

/** Writes HTML with a plain-text fallback, falling back to a selection copy when the async API fails. */
export async function copyHtml(html: string, text: string) {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ]);
      return;
    } catch {
      // Permission policies or lost user activation; try the legacy path below.
    }
  }
  const holder = document.createElement('div');
  holder.contentEditable = 'true';
  holder.style.cssText = 'position:fixed;left:-10000px;top:0';
  holder.append(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true }) ?? '');
  document.body.append(holder);
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(holder);
  selection?.removeAllRanges();
  selection?.addRange(range);
  const copied = document.execCommand('copy');
  selection?.removeAllRanges();
  holder.remove();
  if (!copied) throw new Error('Copy failed');
}

/**
 * Zips Markdown files, in their folders, with the local images they use in `assets/`.
 * Image paths are written relative to each file; repeated names get a number.
 */
export async function markdownArchive(files: { name: string; content: string; folder?: string }[]) {
  const encoder = new TextEncoder();
  const used = new Set<string>();
  const unique = (name: string) => {
    const [, stem, ext] = /^(.*?)(\.[^.]*)?$/.exec(name) ?? [name, name, ''];
    let candidate = name;
    for (let index = 2; used.has(candidate.toLocaleLowerCase()); index += 1)
      candidate = `${stem} ${index}${ext ?? ''}`;
    used.add(candidate.toLocaleLowerCase());
    return candidate;
  };
  const paths = assetPaths(...files.map((file) => file.content));
  const assets = await Promise.all(paths.map(getAsset));
  const zip = createZip([
    ...files.map(({ name, content, folder }) => {
      const up = folder ? '../'.repeat(folder.split('/').length) : '';
      return {
        name: unique(folder ? `${folder}/${name}` : name),
        data: encoder.encode(up ? relativeAssets(content, up) : content),
      };
    }),
    ...assets.flatMap((asset) =>
      asset ? [{ name: asset.path, data: new Uint8Array(asset.data) }] : [],
    ),
  ]);
  return new Blob([zip], { type: 'application/zip' });
}
