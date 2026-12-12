// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownPreview } from '../../packages/editor/src/components/MarkdownPreview';
import { exportDocx } from './docx';

/** Reads the stored (uncompressed) entries the ZIP writer produces. */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, string>();
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extra = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extra;
    files.set(name, new TextDecoder().decode(bytes.subarray(start, start + size)));
    offset = start + size;
  }
  return files;
}

async function exportMarkdown(markdown: string) {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<MarkdownPreview value={markdown} />);
  const blob = await exportDocx(host.querySelector<HTMLElement>('.markdown-body')!, 'Plan & notes');
  expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const files = unzip(new Uint8Array(await blob.arrayBuffer()));
  for (const [name, content] of files) {
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    const parsed = new DOMParser().parseFromString(content, 'application/xml');
    expect(parsed.querySelector('parsererror'), name).toBeNull();
  }
  return files;
}

describe('Word export', () => {
  it('writes a complete, well-formed package', async () => {
    const files = await exportMarkdown('# Title\n\nHello **bold** and *italic* `code`.');
    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/core.xml',
        'word/document.xml',
        'word/styles.xml',
        'word/numbering.xml',
        'word/footnotes.xml',
        'word/settings.xml',
        'word/_rels/document.xml.rels',
      ]),
    );
    const document = files.get('word/document.xml')!;
    expect(document).toContain('<w:pStyle w:val="Heading1"/>');
    expect(document).toMatch(/<w:b\/><\/w:rPr><w:t xml:space="preserve">bold</);
    expect(document).toMatch(/<w:i\/><\/w:rPr><w:t xml:space="preserve">italic</);
    expect(document).toContain('<w:rStyle w:val="CodeChar"/>');
    expect(files.get('docProps/core.xml')).toContain('<dc:title>Plan &amp; notes</dc:title>');
  });

  it('keeps lists, tables, code, links, quotes, and alerts', async () => {
    const document = (
      await exportMarkdown(
        [
          '1. One',
          '2. Two',
          '   - Nested',
          '',
          '- [x] Done',
          '',
          '| A | B |',
          '| :-- | --: |',
          '| 1 | 2 |',
          '',
          '```js',
          'const a = 1;',
          'const b = "<x>";',
          '```',
          '',
          '[Site](https://example.com)',
          '',
          '> [!WARNING]',
          '> Careful.',
        ].join('\n'),
      )
    ).get('word/document.xml')!;
    expect(document.match(/<w:numPr>/g)?.length).toBeGreaterThanOrEqual(3);
    expect(document).toContain('<w:ilvl w:val="1"/>');
    expect(document).toContain('☒ ');
    expect(document).toContain('<w:tbl>');
    expect(document).toMatch(/<w:tblGrid>(<w:gridCol w:w="\d+"\/>){2}<\/w:tblGrid>/);
    // Text belongs only in <w:t>: nothing stray between elements.
    expect(document.replace(/<w:t [^>]*>[^<]*<\/w:t>/g, '')).not.toMatch(/>[^<\s]+</);
    expect(document).toContain('<w:tblHeader/>');
    expect(document).toContain('<w:jc w:val="right"/>');
    expect(document).toContain('const b = &quot;&lt;x&gt;&quot;;');
    expect(document.match(/<w:pStyle w:val="Code"\/>/g)).toHaveLength(2);
    expect(document).toMatch(/<w:hyperlink r:id="rId\d+">/);
    expect(document).toContain('Warning');
    expect(document).toContain('<w:pStyle w:val="Quote"/>');
  });

  it('turns footnotes into Word footnotes and keeps front matter as fields', async () => {
    const files = await exportMarkdown(
      '---\ntitle: Report\n---\n\nClaim[^a] and again[^a].\n\n[^a]: Source, *page 4*.',
    );
    const document = files.get('word/document.xml')!;
    expect(document.match(/<w:footnoteReference w:id="1"\/>/g)).toHaveLength(2);
    expect(document).not.toContain('Footnotes');
    expect(document).toContain('title: ');
    expect(document).toContain('Report');
    const footnotes = files.get('word/footnotes.xml')!;
    expect(footnotes).toContain('<w:footnote w:id="1">');
    expect(footnotes).toContain('<w:footnoteRef/>');
    expect(footnotes).toContain('Source, ');
    expect(footnotes).not.toContain('↩');
  });

  it('strips characters XML cannot hold', async () => {
    const document = (await exportMarkdown('Bell\u0007 here')).get('word/document.xml')!;
    expect(document).toContain('Bell here');
  });
});
