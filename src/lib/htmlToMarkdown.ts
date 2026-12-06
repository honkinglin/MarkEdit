/**
 * Converts clipboard HTML (web pages, Google Docs, Word, Notion) to Markdown.
 * Returns null when the HTML carries no structure worth keeping, so the editor
 * falls back to the plain-text paste.
 */
import { hasRichStructure } from './richText';

const SKIP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'NOSCRIPT', 'TEMPLATE']);
const BLOCK = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'UL',
]);
const BLOCK_SELECTOR = Array.from(BLOCK, (tag) => tag.toLowerCase()).join(',');
/** Block elements, and inline wrappers such as Google Docs' <b> that contain blocks. */
const isBlock = (node: Node) =>
  node.nodeType === Node.ELEMENT_NODE &&
  (BLOCK.has((node as Element).tagName) ||
    (node as Element).querySelector(BLOCK_SELECTOR) !== null);

const escapeText = (text: string) => text.replace(/([\\`*_[\]])/g, '\\$1');
/** Escapes characters that would start a block at the beginning of a line. */
const escapeLineStart = (line: string) =>
  line.replace(/^(\s*)(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/, (_m, space: string, marker: string) =>
    marker.startsWith('#') || marker === '>' || /^[-+]/.test(marker)
      ? `${space}\\${marker}`
      : `${space}${marker.replace(/([.)])/, '\\$1')}`,
  );

function styleOf(element: Element) {
  const style = element.getAttribute('style') ?? '';
  return {
    bold: /font-weight:\s*(bold|[6-9]00)/i.test(style),
    normal: /font-weight:\s*(normal|[1-4]00)/i.test(style),
    italic: /font-style:\s*italic/i.test(style),
    strike: /text-decoration[^;]*line-through/i.test(style),
    mono: /font-family:[^;]*(mono|courier|consolas|menlo)/i.test(style),
  };
}

/** Wraps inline content, keeping surrounding spaces outside the markers. */
function wrap(content: string, marker: string, closing = marker) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(content);
  if (!match || !match[2]) return content;
  return `${match[1]}${marker}${match[2]}${closing}${match[3]}`;
}

function codeSpan(text: string) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    const collapsed = text.replace(/[\s ]+/g, (space) =>
      space.includes(' ') && !/[\n\t]/.test(space) ? ' ' : ' ',
    );
    return escapeText(collapsed);
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  if (SKIP.has(element.tagName)) return '';
  const children = () =>
    Array.from(element.childNodes)
      .map((child) => (isBlock(child) ? block(child) : inline(child)))
      .join('');
  switch (element.tagName) {
    case 'BR':
      return '  \n';
    case 'STRONG':
    case 'B': {
      // Google Docs wraps the whole clipboard in <b style="font-weight:normal">.
      if (styleOf(element).normal) return children();
      return wrap(children(), '**');
    }
    case 'EM':
    case 'I':
      return wrap(children(), '*');
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return wrap(children(), '~~');
    case 'CODE':
    case 'KBD':
    case 'SAMP': {
      const text = (element.textContent ?? '').replace(/\s+/g, ' ');
      return text.trim() ? codeSpan(text) : text;
    }
    case 'A': {
      const href = element.getAttribute('href') ?? '';
      const label = Array.from(element.childNodes)
        .map((child) => inline(child))
        .join('')
        .trim();
      if (!href || href.startsWith('javascript:') || href.startsWith('#')) return label;
      if (!label) return '';
      if (label === href || label === escapeText(href)) return `<${href}>`;
      return `[${label}](${href.replace(/[ ()]/g, encodeURIComponent)})`;
    }
    case 'IMG': {
      const src = element.getAttribute('src') ?? '';
      if (!src || src.startsWith('data:') || src.startsWith('file:')) return '';
      const alt = escapeText(element.getAttribute('alt') ?? '');
      return `![${alt}](${src.replace(/[ ()]/g, encodeURIComponent)})`;
    }
    case 'INPUT':
      return '';
    case 'SPAN':
    case 'FONT': {
      const style = styleOf(element);
      let content = children();
      if (style.mono && content.trim()) return codeSpan(element.textContent ?? '');
      if (style.strike) content = wrap(content, '~~');
      if (style.italic) content = wrap(content, '*');
      if (style.bold) content = wrap(content, '**');
      return content;
    }
    default:
      return children();
  }
}

/** Joins block outputs, separated by one blank line and trimmed of extra ones. */
function blocks(nodes: Node[]) {
  const parts: string[] = [];
  let run = '';
  const flush = () => {
    const text = run
      .split('\n')
      .map((line) =>
        line.replace(/^ +(?=\S)/, '').replace(/[ \t]+$/, (space) => (space === '  ' ? space : '')),
      )
      .join('\n')
      .trim();
    if (text) parts.push(text.split('\n').map(escapeLineStart).join('\n'));
    run = '';
  };
  for (const node of nodes) {
    if (isBlock(node)) {
      flush();
      const text = block(node);
      if (text.trim()) parts.push(text.replace(/^\n+|\n+$/g, ''));
    } else {
      run += inline(node);
    }
  }
  flush();
  return parts.join('\n\n');
}

function listItem(item: Element, marker: string) {
  const checkbox = item.querySelector(
    ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]',
  );
  const task = checkbox
    ? (checkbox as HTMLInputElement).checked || checkbox.hasAttribute('checked')
      ? '[x] '
      : '[ ] '
    : '';
  let body = blocks(Array.from(item.childNodes)) || '';
  // Items with at most one paragraph (Google Docs wraps every item in <p>) stay tight.
  const paragraphs = Array.from(item.children).filter((child) => child.tagName === 'P').length;
  if (paragraphs <= 1) body = body.replace(/\n{2,}/g, '\n');
  const indent = ' '.repeat(marker.length + 1);
  const [first = '', ...rest] = body.split('\n');
  const tight = rest.map((line) => (line ? indent + line : line));
  return `${marker} ${task}${first}${tight.length ? '\n' + tight.join('\n') : ''}`;
}

function list(element: Element) {
  const ordered = element.tagName === 'OL';
  let index = Number(element.getAttribute('start') ?? '1') || 1;
  const items = Array.from(element.children).filter((child) => child.tagName === 'LI');
  return items
    .map((item) => listItem(item, ordered ? `${index++}.` : '-'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

function cellText(cell: Element) {
  return blocks(Array.from(cell.childNodes)).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim();
}

function table(element: Element) {
  const rows = Array.from(element.querySelectorAll('tr')).filter(
    (row) => row.closest('table') === element,
  );
  if (!rows.length) return '';
  const cells = rows.map((row) =>
    Array.from(row.children)
      .filter((cell) => cell.tagName === 'TD' || cell.tagName === 'TH')
      .map((cell) => cellText(cell)),
  );
  const width = Math.max(...cells.map((row) => row.length));
  if (width === 0) return '';
  const pad = (row: string[]) => [...row, ...Array<string>(width - row.length).fill('')];
  const [header, ...body] = cells.map(pad);
  const line = (row: string[]) => `| ${row.join(' | ')} |`;
  return [line(header), line(Array<string>(width).fill('---')), ...body.map(line)].join('\n');
}

/** Code keeps its whitespace; highlighter spans are flattened, line wrappers become newlines. */
function preText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  if (element.tagName === 'BR') return '\n';
  const text = Array.from(element.childNodes).map(preText).join('');
  return (element.tagName === 'DIV' || element.tagName === 'P') && !text.endsWith('\n')
    ? `${text}\n`
    : text;
}

function block(node: Node): string {
  const element = node as Element;
  switch (element.tagName) {
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6': {
      const text = inline(element).replace(/\s+/g, ' ').trim();
      return text
        ? `${'#'.repeat(Number(element.tagName[1]))} ${text.replace(/^\*\*(.*)\*\*$/, '$1')}`
        : '';
    }
    case 'P':
    case 'DIV':
    case 'SECTION':
    case 'ARTICLE':
    case 'MAIN':
    case 'HEADER':
    case 'FOOTER':
    case 'ASIDE':
    case 'NAV':
    case 'ADDRESS':
    case 'FIGURE':
    case 'FIGCAPTION':
    case 'FORM':
    case 'DL':
    case 'DT':
    case 'DD':
      return blocks(Array.from(element.childNodes));
    case 'BLOCKQUOTE':
      return blocks(Array.from(element.childNodes))
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    case 'UL':
    case 'OL':
      return list(element);
    case 'LI':
      return listItem(element, '-');
    case 'PRE': {
      const code = element.querySelector('code');
      const language =
        /(?:language|lang)-([\w+#-]+)/.exec(`${code?.className ?? ''} ${element.className}`)?.[1] ??
        element.getAttribute('data-language') ??
        '';
      const text = preText(element).replace(/\n+$/, '');
      const longest = Math.max(2, ...(text.match(/^`{3,}/gm) ?? []).map((run) => run.length));
      const fence = '`'.repeat(longest + 1);
      return `${fence}${language}\n${text}\n${fence}`;
    }
    case 'HR':
      return '---';
    case 'TABLE':
      return table(element);
    default:
      return blocks(Array.from(element.childNodes));
  }
}

export function htmlToMarkdown(html: string): string | null {
  if (!hasRichStructure(html)) return null;
  const document = new DOMParser().parseFromString(html, 'text/html');
  const body = document.body;
  if (!body) return null;
  // Word and some sites leave conditional comments and empty paragraphs behind.
  const markdown = blocks(Array.from(body.childNodes))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return markdown || null;
}
