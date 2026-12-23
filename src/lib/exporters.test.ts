// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { cleanPreview, htmlDocument, richTextHtml } from './exporters';
import { saveImage } from './assets';

function article(html: string) {
  const node = document.createElement('article');
  node.innerHTML = html;
  return node;
}

describe('exporters', () => {
  it('strips editor-only markup and keeps MathML', async () => {
    const clean = await cleanPreview(
      article(
        '<h2 data-source-line="3" data-heading-text="A" id="a">A</h2>' +
          '<div class="code-block"><div class="code-caption"><span>ts</span><button>Copy code</button></div><pre><code>x</code></pre></div>' +
          '<span class="katex"><span class="katex-mathml"><math><mi>x</mi><annotation>x</annotation></math></span><span class="katex-html">x</span></span>',
      ),
    );
    expect(clean.querySelector('button')).toBeNull();
    expect(clean.querySelector('.katex-html')).toBeNull();
    expect(clean.querySelector('math mi')?.textContent).toBe('x');
    expect(clean.querySelector('annotation')).toBeNull();
    expect(clean.querySelector('h2')?.getAttribute('data-source-line')).toBeNull();
    expect(clean.querySelector('h2')?.id).toBe('a');
  });

  it('exports tasks in their present state, and not clickable', async () => {
    const source = article('<input type="checkbox" checked><input type="checkbox">');
    const [first, second] = source.querySelectorAll('input');
    first.checked = false;
    second.checked = true;
    const clean = await cleanPreview(source);
    expect(clean.innerHTML).toBe(
      '<input type="checkbox" disabled=""><input type="checkbox" checked="" disabled="">',
    );
  });

  it('keeps only the text of links between documents', async () => {
    const clean = await cleanPreview(
      article('<p>See <a href="#/doc/a1"><em>Plan</em></a> and <a href="#/new/B">B</a></p>'),
    );
    expect(clean.innerHTML).toBe('<p>See <em>Plan</em> and B</p>');
  });

  it('points GitHub-style heading links at the exported heading ids', async () => {
    const clean = await cleanPreview(
      article(
        '<ul><li><a href="#%E4%B8%AD%E6%96%87">中文</a></li><li><a href="#missing">x</a></li></ul>' +
          '<h2 id="p-heading-中文" data-slug="中文">中文</h2>',
      ),
    );
    const links = clean.querySelectorAll('a');
    expect(links[0].getAttribute('href')).toBe('#p-heading-中文');
    expect(links[1].getAttribute('href')).toBe('#missing');
    expect(clean.querySelector('[data-slug]')).toBeNull();
  });

  it('embeds local images and restores remote sources', async () => {
    const path = await saveImage(new Blob([new Uint8Array([1, 2])], { type: 'image/png' }));
    const clean = await cleanPreview(
      article(
        `<img src="blob:local" data-source="${path}" loading="lazy"><img src="https://example.com/a.png" data-source="https://example.com/a.png">`,
      ),
    );
    const [local, remote] = clean.querySelectorAll('img');
    expect(local.getAttribute('src')).toBe('data:image/png;base64,AQI=');
    expect(local.hasAttribute('data-source')).toBe(false);
    expect(remote.getAttribute('src')).toBe('https://example.com/a.png');
  });

  it('builds a standalone HTML document with an escaped title', () => {
    const html = htmlDocument('<p>Hi</p>', 'A <b> & "c"');
    expect(html).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot;</title>');
    expect(html).toContain('<article class="markdown-body">');
  });

  it('inlines styles for rich-text paste', async () => {
    const html = await richTextHtml(
      article('<blockquote><p>q</p></blockquote><p><code>c</code></p>'),
    );
    expect(html).toMatch(/<blockquote style="[^"]*border-left/);
    expect(html).toMatch(/<code style="[^"]*background/);
  });
});
