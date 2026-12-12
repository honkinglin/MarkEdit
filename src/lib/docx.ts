/**
 * Word (.docx) export, built from the rendered preview: headings, paragraphs,
 * emphasis, links, lists (nested, numbered, tasks), quotes and alerts, code,
 * tables, images (local ones embedded), diagrams as pictures, formulas as their
 * TeX source, front matter, and real Word footnotes. Loaded only when used.
 */
import { getAsset, isAssetPath } from './assets';
import { createZip } from './zip';

const EMU_PER_PX = 9525;
/** Text width of an A4/Letter page with 1-inch margins, in pixels at 96 dpi. */
const MAX_IMAGE_WIDTH = 624;
const CODE_FONT = 'Consolas';

const xml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );
// Characters XML 1.0 does not allow.
// eslint-disable-next-line no-control-regex
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  color?: string;
  math?: boolean;
}

interface Media {
  name: string;
  data: Uint8Array;
}

interface Picture {
  data: Uint8Array;
  extension: 'png' | 'jpeg' | 'gif';
  width: number;
  height: number;
}

const ALERT_COLORS: Record<string, string> = {
  note: '2F6AA8',
  tip: '2C7250',
  important: '7A4FB0',
  warning: '8A5D00',
  caution: 'B14A2C',
};

async function loadImage(url: string) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  await image.decode();
  return image;
}

/** Draws an image to PNG (for formats Word may not show, and for diagrams). */
async function toPng(url: string, width: number, height: number): Promise<Picture | null> {
  try {
    const image = await loadImage(url);
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return {
      data: new Uint8Array(await blob.arrayBuffer()),
      extension: 'png',
      width,
      height,
    };
  } catch {
    return null;
  }
}

async function pictureFromBytes(data: Uint8Array, type: string): Promise<Picture | null> {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth || 300;
    const height = image.naturalHeight || 200;
    if (type === 'image/png') return { data, extension: 'png', width, height };
    if (type === 'image/jpeg') return { data, extension: 'jpeg', width, height };
    if (type === 'image/gif') return { data, extension: 'gif', width, height };
    return await toPng(url, width, height);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pictureFromImage(image: HTMLImageElement): Promise<Picture | null> {
  const source = image.dataset.source ?? image.getAttribute('src') ?? '';
  if (isAssetPath(source)) {
    const asset = await getAsset(source);
    return asset ? pictureFromBytes(new Uint8Array(asset.data), asset.type) : null;
  }
  try {
    const response = await fetch(image.currentSrc || image.src);
    if (!response.ok) return null;
    const blob = await response.blob();
    return pictureFromBytes(new Uint8Array(await blob.arrayBuffer()), blob.type);
  } catch {
    // Images on other sites usually refuse to be read; they stay as links.
    return null;
  }
}

async function pictureFromSvg(svg: SVGSVGElement): Promise<Picture | null> {
  const box = svg.getBoundingClientRect();
  const viewBox = svg.viewBox?.baseVal;
  const width = box.width || viewBox?.width || 600;
  const height = box.height || viewBox?.height || 400;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  const source = new XMLSerializer().serializeToString(copy);
  return toPng(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`, width, height);
}

class DocxWriter {
  media: Media[] = [];
  relationships: string[] = [];
  footnotes: string[] = [];
  private footnoteIds = new Map<string, number>();
  private footnoteSources = new Map<string, HTMLElement>();
  private lists = 0;
  private numbering: string[] = [];
  private nextRel = 10;
  private nextPicture = 1;

  constructor(root: HTMLElement) {
    for (const item of root.querySelectorAll<HTMLElement>('.footnotes li[id]'))
      this.footnoteSources.set(item.id, item);
  }

  private relationship(type: string, target: string, external = false) {
    const id = `rId${(this.nextRel += 1)}`;
    this.relationships.push(
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`,
    );
    return id;
  }

  private newList(ordered: boolean, start: number) {
    this.lists += 1;
    const id = this.lists;
    this.numbering.push(
      `<w:num w:numId="${id}"><w:abstractNumId w:val="${ordered ? 2 : 1}"/>${
        ordered
          ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride>`
          : ''
      }</w:num>`,
    );
    return id;
  }

  numberingXml() {
    const level = (ilvl: number, ordered: boolean) => {
      const bullets = ['•', '◦', '▪'];
      const formats = ['decimal', 'lowerLetter', 'lowerRoman'];
      return `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? formats[ilvl % 3] : 'bullet'}"/><w:lvlText w:val="${ordered ? `%${ilvl + 1}.` : bullets[ilvl % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (ilvl + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
    };
    const abstract = (id: number, ordered: boolean) =>
      `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from(
        { length: 9 },
        (_, index) => level(index, ordered),
      ).join('')}</w:abstractNum>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abstract(1, false)}${abstract(2, true)}${this.numbering.join('')}</w:numbering>`;
  }

  /* ---------- Runs ---------- */

  private run(text: string, style: RunStyle) {
    if (!text) return '';
    const props = [
      style.code
        ? '<w:rStyle w:val="CodeChar"/>'
        : style.link
          ? '<w:rStyle w:val="Hyperlink"/>'
          : '',
      style.math ? '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>' : '',
      style.bold ? '<w:b/>' : '',
      style.italic || style.math ? '<w:i/>' : '',
      style.strike ? '<w:strike/>' : '',
      style.color ? `<w:color w:val="${style.color}"/>` : '',
      style.superscript ? '<w:vertAlign w:val="superscript"/>' : '',
      style.subscript ? '<w:vertAlign w:val="subscript"/>' : '',
    ].join('');
    return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(clean(text))}</w:t></w:r>`;
  }

  private async picture(picture: Picture, alt: string) {
    const name = `image${this.nextPicture}.${picture.extension}`;
    const id = this.nextPicture;
    this.nextPicture += 1;
    this.media.push({ name, data: picture.data });
    const rel = this.relationship('image', `media/${name}`);
    const scale = Math.min(1, MAX_IMAGE_WIDTH / picture.width);
    const cx = Math.round(picture.width * scale * EMU_PER_PX);
    const cy = Math.round(picture.height * scale * EMU_PER_PX);
    const description = xml(clean(alt));
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${description}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}" descr="${description}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  private async footnote(href: string) {
    const key = decodeURIComponent(href.replace(/^#/, ''));
    const existing = this.footnoteIds.get(key);
    if (existing !== undefined) return existing;
    const source = this.footnoteSources.get(key);
    if (!source) return null;
    const id = this.footnoteIds.size + 1;
    this.footnoteIds.set(key, id);
    const copy = source.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[data-footnote-backref]').forEach((node) => node.remove());
    const paragraphs = await this.blocks(copy, { style: 'FootnoteText' });
    // The note's number goes at the start of its first paragraph.
    const mark = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>';
    const body = paragraphs.length
      ? paragraphs.replace(/(<w:p>(?:<w:pPr>.*?<\/w:pPr>)?)/, `$1${mark}`)
      : `<w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr>${mark}</w:p>`;
    this.footnotes.push(`<w:footnote w:id="${id}">${body}</w:footnote>`);
    return id;
  }

  /** Inline content of an element as runs. */
  async inline(node: Node, style: RunStyle = {}, preserve = false): Promise<string> {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = preserve
        ? (node.textContent ?? '')
        : (node.textContent ?? '').replace(/\s+/g, ' ');
      if (!preserve || !text.includes('\n')) return this.run(text, style);
      return text
        .split('\n')
        .map((line, index) => (index ? '<w:r><w:br/></w:r>' : '') + this.run(line, style))
        .join('');
    }
    if (!(node instanceof HTMLElement || node instanceof SVGElement)) return '';
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (element.classList.contains('sr-only') || element.getAttribute('aria-hidden') === 'true')
      return '';
    if (element.classList.contains('katex') || element.classList.contains('formula-source')) {
      const tex =
        element.querySelector('annotation[encoding="application/x-tex"]')?.textContent ??
        element.textContent ??
        '';
      return this.run(tex.trim(), { ...style, math: true });
    }
    const children = async (next: RunStyle) => {
      let out = '';
      for (const child of element.childNodes) out += await this.inline(child, next, preserve);
      return out;
    };
    switch (tag) {
      case 'strong':
      case 'b':
        return children({ ...style, bold: true });
      case 'em':
      case 'i':
        return children({ ...style, italic: true });
      case 'del':
      case 's':
        return children({ ...style, strike: true });
      case 'code':
        return children({ ...style, code: true });
      case 'sub':
        return children({ ...style, subscript: true });
      case 'br':
        return '<w:r><w:br/></w:r>';
      case 'input':
        return this.run((element as HTMLInputElement).checked ? '☒ ' : '☐ ', style);
      case 'button':
        return '';
      case 'img': {
        const image = element as HTMLImageElement;
        const picture = await pictureFromImage(image);
        if (picture) return this.picture(picture, image.alt);
        return this.run(image.alt || image.src, { ...style, italic: true });
      }
      case 'svg': {
        const picture = await pictureFromSvg(element as unknown as SVGSVGElement);
        return picture ? this.picture(picture, '') : '';
      }
      case 'sup': {
        const reference = element.querySelector<HTMLAnchorElement>('a[data-footnote-ref]');
        if (reference) {
          const id = await this.footnote(reference.getAttribute('href') ?? '');
          if (id !== null)
            return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${id}"/></w:r>`;
        }
        return children({ ...style, superscript: true });
      }
      case 'a': {
        const href = element.getAttribute('href') ?? '';
        if (!/^(https?:|mailto:)/i.test(href)) return children(style);
        const rel = this.relationship('hyperlink', href, true);
        return `<w:hyperlink r:id="${rel}">${await children({ ...style, link: true })}</w:hyperlink>`;
      }
      default:
        return children(style);
    }
  }

  /* ---------- Blocks ---------- */

  private paragraph(content: string, props = '') {
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${content}</w:p>`;
  }

  /** Block content of an element as paragraphs and tables. */
  async blocks(
    root: Element,
    context: { style?: string; indent?: number; list?: { id: number; level: number } } = {},
  ): Promise<string> {
    let out = '';
    let pending: Node[] = [];
    const paragraphProps = (style = context.style) =>
      [
        style ? `<w:pStyle w:val="${style}"/>` : '',
        context.indent ? `<w:ind w:left="${context.indent}"/>` : '',
      ].join('');
    const flush = async () => {
      if (!pending.some((node) => (node.textContent ?? '').trim() || node instanceof Element)) {
        pending = [];
        return;
      }
      let runs = '';
      for (const node of pending) runs += await this.inline(node);
      pending = [];
      if (runs) out += this.paragraph(runs, paragraphProps());
    };
    for (const node of root.childNodes) {
      if (!(node instanceof Element) || !isBlock(node)) {
        pending.push(node);
        continue;
      }
      await flush();
      out += await this.block(node as HTMLElement, context, paragraphProps);
    }
    await flush();
    return out;
  }

  private async block(
    element: HTMLElement,
    context: { style?: string; indent?: number; list?: { id: number; level: number } },
    paragraphProps: (style?: string) => string,
  ): Promise<string> {
    const tag = element.tagName.toLowerCase();
    if (element.classList.contains('sr-only') || element.classList.contains('code-caption'))
      return '';
    if (element.classList.contains('footnotes')) return '';
    if (/^h[1-6]$/.test(tag)) {
      let runs = '';
      for (const child of element.childNodes) runs += await this.inline(child);
      return this.paragraph(runs, `<w:pStyle w:val="Heading${tag[1]}"/>`);
    }
    if (tag === 'p') {
      let runs = '';
      const title = element.classList.contains('markdown-alert-title');
      const alert = element.closest('.markdown-alert');
      const color = title && alert ? ALERT_COLORS[alertKind(alert)] : undefined;
      for (const child of element.childNodes)
        runs += await this.inline(child, title ? { bold: true, color } : {});
      return runs ? this.paragraph(runs, paragraphProps()) : '';
    }
    if (tag === 'blockquote' || element.classList.contains('markdown-alert')) {
      return this.blocks(element, {
        ...context,
        style: 'Quote',
        indent: (context.indent ?? 0) + 0,
      });
    }
    if (tag === 'ul' || tag === 'ol') {
      const level = context.list ? context.list.level + 1 : 0;
      const id =
        context.list && level > 0 && tag === 'ul'
          ? context.list.id
          : this.newList(tag === 'ol', Number(element.getAttribute('start') ?? 1));
      let out = '';
      for (const item of element.children) {
        if (item.tagName.toLowerCase() !== 'li') continue;
        out += await this.listItem(item as HTMLElement, { id, level });
      }
      return out;
    }
    if (tag === 'pre') {
      const code = element.querySelector('code') ?? element;
      const lines = (code.textContent ?? '').replace(/\n$/, '').split('\n');
      return lines
        .map((line) => this.paragraph(this.run(line, {}) || '', '<w:pStyle w:val="Code"/>'))
        .join('');
    }
    if (tag === 'table') return this.table(element as HTMLTableElement);
    if (tag === 'hr')
      return this.paragraph(
        '',
        '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C9CEC6"/></w:pBdr>',
      );
    if (tag === 'dl') return this.definitionList(element);
    if (
      element.classList.contains('formula-display') ||
      element.classList.contains('formula-block') ||
      element.classList.contains('katex-display')
    ) {
      const runs = await this.inline(element);
      return this.paragraph(runs, '<w:jc w:val="center"/>');
    }
    if (element.classList.contains('mermaid-block')) {
      const svg = element.querySelector('svg');
      const picture = svg ? await pictureFromSvg(svg) : null;
      return picture
        ? this.paragraph(await this.picture(picture, ''), '<w:jc w:val="center"/>')
        : '';
    }
    // Containers (sections, divs, figures): their content.
    return this.blocks(element, context);
  }

  private async listItem(item: HTMLElement, list: { id: number; level: number }) {
    const numbering = `<w:numPr><w:ilvl w:val="${list.level}"/><w:numId w:val="${list.id}"/></w:numPr>`;
    const task = item.querySelector(
      ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]',
    );
    let out = '';
    let first = true;
    let pending: Node[] = [];
    const flush = async () => {
      if (!pending.some((node) => (node.textContent ?? '').trim() || node instanceof Element)) {
        pending = [];
        return;
      }
      let runs = '';
      for (const node of pending) runs += await this.inline(node);
      pending = [];
      out += this.paragraph(
        runs,
        first && !task
          ? `<w:pStyle w:val="ListParagraph"/>${numbering}`
          : `<w:pStyle w:val="ListParagraph"/><w:ind w:left="${720 * (list.level + 1)}"/>`,
      );
      first = false;
    };
    for (const node of item.childNodes) {
      const tag = node instanceof Element ? node.tagName.toLowerCase() : '';
      if (tag === 'ul' || tag === 'ol') {
        await flush();
        out += await this.block(node as HTMLElement, { list }, () => '');
      } else if (tag === 'p') {
        await flush();
        pending = [...node.childNodes];
        await flush();
      } else if (node instanceof Element && isBlock(node)) {
        await flush();
        out += await this.block(
          node as HTMLElement,
          { indent: 720 * (list.level + 1) },
          () => `<w:ind w:left="${720 * (list.level + 1)}"/>`,
        );
      } else pending.push(node);
    }
    await flush();
    return out;
  }

  private async table(table: HTMLTableElement) {
    const rows = Array.from(table.rows);
    const columns = Math.max(1, ...rows.map((row) => row.cells.length));
    const width = Math.floor(9360 / columns);
    let out = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>`;
    for (const row of rows) {
      const header = row.parentElement?.tagName.toLowerCase() === 'thead';
      out += `<w:tr>${header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}`;
      for (let index = 0; index < columns; index += 1) {
        const cell = row.cells[index];
        let runs = '';
        if (cell)
          for (const child of cell.childNodes)
            runs += await this.inline(child, header ? { bold: true } : {});
        const align = cell?.style.textAlign || cell?.getAttribute('align') || '';
        out += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${header ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4EF"/>' : ''}</w:tcPr>${this.paragraph(runs, `<w:spacing w:before="40" w:after="40"/>${align === 'center' || align === 'right' ? `<w:jc w:val="${align}"/>` : ''}`)}</w:tc>`;
      }
      out += '</w:tr>';
    }
    return `${out}</w:tbl>${this.paragraph('')}`;
  }

  private async definitionList(list: HTMLElement) {
    let out = '';
    for (const term of list.querySelectorAll('dt')) {
      const value =
        term.nextElementSibling?.tagName.toLowerCase() === 'dd' ? term.nextElementSibling : null;
      out += this.paragraph(
        this.run(`${term.textContent ?? ''}: `, { bold: true, color: '626964' }) +
          (value ? await this.inline(value) : ''),
        '<w:spacing w:before="0" w:after="40"/>',
      );
    }
    return out + this.paragraph('');
  }
}

const BLOCK_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'pre',
  'blockquote',
  'table',
  'hr',
  'div',
  'section',
  'figure',
  'dl',
  'article',
  'details',
]);
function isBlock(element: Element) {
  const tag = element.tagName.toLowerCase();
  // Display formulas are spans: one wraps them for source mapping.
  if (tag === 'span')
    return (
      element.matches('.formula-block, .formula-display, .katex-display') ||
      element.querySelector(':scope > .formula-block, :scope > .formula-display') !== null
    );
  return BLOCK_TAGS.has(tag);
}
function alertKind(alert: Element) {
  const match = /markdown-alert-(\w+)/.exec(alert.className);
  return match?.[1] ?? 'note';
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${[1, 2, 3, 4, 5, 6]
  .map(
    (level) =>
      `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${level === 1 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="1F2E27"/><w:sz w:val="${[40, 32, 28, 24, 22, 22][level - 1]}"/></w:rPr></w:style>`,
  )
  .join('')}
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="91AB8C"/></w:pBdr><w:ind w:left="240"/></w:pPr><w:rPr><w:color w:val="5F6B62"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F6F7F4"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="120" w:right="120"/></w:pPr><w:rPr><w:rFonts w:ascii="${CODE_FONT}" w:hAnsi="${CODE_FONT}" w:cs="${CODE_FONT}"/><w:sz w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Inline Code"/><w:rPr><w:rFonts w:ascii="${CODE_FONT}" w:hAnsi="${CODE_FONT}" w:cs="${CODE_FONT}"/><w:sz w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="F1F3EF"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="326C52"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D9DDD6"/><w:left w:val="single" w:sz="4" w:color="D9DDD6"/><w:bottom w:val="single" w:sz="4" w:color="D9DDD6"/><w:right w:val="single" w:sz="4" w:color="D9DDD6"/><w:insideH w:val="single" w:sz="4" w:color="D9DDD6"/><w:insideV w:val="single" w:sz="4" w:color="D9DDD6"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;

/** Builds a .docx file from a rendered Markdown preview. */
export async function exportDocx(article: HTMLElement, title: string): Promise<Blob> {
  const writer = new DocxWriter(article);
  const body = await writer.blocks(article);
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const ns =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${ns}><w:body>${body || '<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const footnotes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes ${ns}><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${writer.footnotes.join('')}</w:footnotes>`;
  const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${writer.relationships.join('')}</Relationships>`;
  const settings = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(clean(title))}</dc:title><dc:creator>MarkEdit</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const encoder = new TextEncoder();
  const text = (name: string, content: string) => ({ name, data: encoder.encode(content) });
  const zip = createZip([
    text('[Content_Types].xml', contentTypes),
    text('_rels/.rels', rootRels),
    text('docProps/core.xml', core),
    text('word/document.xml', document),
    text('word/styles.xml', STYLES),
    text('word/numbering.xml', writer.numberingXml()),
    text('word/footnotes.xml', footnotes),
    text('word/settings.xml', settings),
    text('word/_rels/document.xml.rels', documentRels),
    ...writer.media.map((media) => ({ name: `word/media/${media.name}`, data: media.data })),
  ]);
  return new Blob([zip], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
