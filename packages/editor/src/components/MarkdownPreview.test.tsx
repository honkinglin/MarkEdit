import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownPreview } from './MarkdownPreview';
describe('Markdown preview', () => {
  it('渲染 GFM 表格和任务列表', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview value={'| A | B |\n| --- | --- |\n| 1 | 2 |\n\n- [x] 完成'} />,
    );
    expect(html).toMatch(/<table[ >]/);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
  });
  it('不执行原始 HTML，不保留 javascript 链接', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview
        value={
          '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[危险](javascript:alert%281%29)'
        }
      />,
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('javascript:');
  });
});

describe('扩展 Markdown 结构', () => {
  it('公式与代码块保留源码位置，内联公式不产生嵌套 pre', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview value={'行内 $x^2$\n\n$$\nx + y\n$$\n\n```tsx\nconst n = 1;\n```'} />,
    );
    expect(html).toContain('x^2');
    expect(html).toContain('data-source-line="3"');
    expect(html).toContain('data-source-line="7"');
    expect(html).toContain('preview-code-region');
    expect(html).not.toContain('<pre><pre');
  });
  it('旧流程图语法明确提示迁移，原始 HTML 仍被忽略', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview
        value={'```flow\na=>start: 开始\n```\n\n<iframe src="https://example.com"></iframe>'}
      />,
    );
    expect(html).toContain('flow syntax is not supported');
    expect(html).not.toContain('<iframe');
  });
});

describe('alerts, footnotes, and front matter', () => {
  it('turns [!NOTE]-style quotes into titled callouts', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview
        value={'> [!WARNING]\n> Back up first.\n\n> [!tip] Inline text\n\n> plain'}
      />,
    );
    expect(html).toContain('class="markdown-alert markdown-alert-warning"');
    expect(html).toContain('<p class="markdown-alert-title">Warning</p>');
    expect(html).toContain('Back up first.');
    expect(html).not.toContain('[!WARNING]');
    // As on GitHub, the marker must be alone on its line.
    expect(html).not.toContain('markdown-alert-tip');
    expect(html).toMatch(/<blockquote[^>]*>\s*<p[^>]*>plain/);
    const zh = renderToStaticMarkup(<MarkdownPreview locale="zh" value={'> [!NOTE]\n> 文字'} />);
    expect(zh).toContain('>注意</p>');
  });

  it('renders footnotes with a hidden, translated heading', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview locale="zh" value={'Text[^1].\n\n[^1]: The note.'} />,
    );
    expect(html).toContain('data-footnote-ref');
    expect(html).toMatch(/<h2[^>]*class="sr-only"[^>]*>脚注<\/h2>/);
    expect(html).toContain('The note.');
  });

  it('shows front matter as fields, not as a rule and a heading', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview value={'---\ntitle: "Plan"\ntags:\n  - work\n  - q3\n---\n\n# Body'} />,
    );
    expect(html).toContain('class="front-matter"');
    expect(html).toContain('<div><dt>title</dt><dd>Plan</dd></div>');
    expect(html).toContain('<dt>tags</dt><dd>work, q3</dd>');
    expect(html).not.toContain('<hr');
    expect(html.match(/<h[12]/g)).toHaveLength(1);
    expect(html).toContain('data-source-line="8"');
    // Only at the very top.
    expect(
      renderToStaticMarkup(<MarkdownPreview value={'Text\n\n---\na: b\n---'} />),
    ).not.toContain('front-matter');
  });
});

describe('splitFrontMatter', () => {
  it('keeps line numbers and ignores unclosed or misplaced blocks', async () => {
    const { splitFrontMatter } = await import('../lib/frontMatter');
    const split = splitFrontMatter('---\r\na: 1\r\n...\r\nBody');
    expect(split.frontMatter?.fields).toEqual([['a', '1']]);
    expect(split.body.split('\n')).toHaveLength(4);
    expect(split.body.endsWith('Body')).toBe(true);
    expect(splitFrontMatter('---\na: 1\n\nNo end').frontMatter).toBeNull();
    expect(splitFrontMatter('Text\n---\na: 1\n---').frontMatter).toBeNull();
    expect(splitFrontMatter('---\n---\nBody').frontMatter?.fields).toEqual([]);
  });
});
