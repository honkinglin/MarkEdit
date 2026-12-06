// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from './htmlToMarkdown';

describe('htmlToMarkdown', () => {
  it('leaves unstructured HTML to the plain-text paste', () => {
    expect(htmlToMarkdown('<div><span style="color:red">just text</span></div>')).toBeNull();
    expect(htmlToMarkdown('<meta charset="utf-8"><span>hello</span>')).toBeNull();
  });

  it('converts headings, emphasis, links, and paragraphs', () => {
    const html =
      '<h2>Title</h2><p>Some <strong>bold</strong>, <em>italic</em> and <a href="https://example.com">a link</a>.</p><p>Second <del>old</del> <code>x | y</code></p>';
    expect(htmlToMarkdown(html)).toBe(
      '## Title\n\nSome **bold**, *italic* and [a link](https://example.com).\n\nSecond ~~old~~ `x | y`',
    );
  });

  it('keeps spaces outside emphasis markers and escapes Markdown characters', () => {
    expect(htmlToMarkdown('<p>a<b> bold </b>b 2*3 [x]</p>')).toBe('a **bold** b 2\\*3 \\[x\\]');
    expect(htmlToMarkdown('<p><b># not a heading</b></p><p>- not a list</p>')).toBe(
      '**# not a heading**\n\n\\- not a list',
    );
  });

  it('converts nested and ordered lists with tasks', () => {
    const html =
      '<ul><li>One<ul><li>Nested</li></ul></li><li><input type="checkbox" checked> Done</li></ul><ol start="3"><li>Three</li><li>Four</li></ol>';
    expect(htmlToMarkdown(html)).toBe('- One\n  - Nested\n- [x] Done\n\n3. Three\n4. Four');
  });

  it('converts code blocks with their language and keeps whitespace', () => {
    const html =
      '<pre><code class="language-ts"><span class="k">const</span> a = 1;\n  <b>return</b> a;\n</code></pre>';
    expect(htmlToMarkdown(html)).toBe('```ts\nconst a = 1;\n  return a;\n```');
  });

  it('converts tables, quotes, rules, and images', () => {
    const html =
      '<table><tr><th>Name</th><th>Note</th></tr><tr><td>A</td><td>x|y</td></tr><tr><td>B</td></tr></table><blockquote><p>Quote</p><p>More</p></blockquote><hr><img src="https://e.com/a.png" alt="pic">';
    expect(htmlToMarkdown(html)).toBe(
      '| Name | Note |\n| --- | --- |\n| A | x\\|y |\n| B |  |\n\n> Quote\n>\n> More\n\n---\n\n![pic](https://e.com/a.png)',
    );
  });

  it('understands Google Docs style-based formatting', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700;">Bold</span><span> and </span><span style="font-style:italic;">italic</span></p></b>';
    expect(htmlToMarkdown(html)).toBe('**Bold** and *italic*');
  });

  it('keeps blocks apart inside a Google Docs wrapper', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-2"><h2>Title</h2><p><span style="font-weight:700">Bold</span> text</p><ul><li><p>one</p></li><li><p>two</p></li></ul></b>';
    expect(htmlToMarkdown(html)).toBe('## Title\n\n**Bold** text\n\n- one\n- two');
  });

  it('drops scripts, styles, and unsafe links', () => {
    expect(
      htmlToMarkdown(
        '<style>p{}</style><p><a href="javascript:alert(1)">click</a> <b>ok</b></p><script>x()</script>',
      ),
    ).toBe('click **ok**');
  });
});
