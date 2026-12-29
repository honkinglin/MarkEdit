import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openPanel, replaceMarkdown, showView } from './helpers';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeVisible();
}
async function openCommands(page: Page) {
  const button = page.getByRole('button', { name: 'Open command menu' });
  if (await button.isVisible()) await button.click();
  else await page.keyboard.press('ControlOrMeta+k');
}
async function command(page: Page, label: string) {
  await openCommands(page);
  await page.getByRole('combobox', { name: 'Search commands and documents' }).fill(label);
  await page.getByRole('combobox', { name: 'Search commands and documents' }).press('Enter');
}

test('中文编辑、保存、刷新与 Markdown 下载', async ({ page, isMobile }, info) => {
  await ready(page);
  const source = '# 发布验收\n\n中文内容与 **格式**。\n\n## 第二节\n\n- [x] 完成';
  await replaceMarkdown(page, 'Markdown source', source);
  await page.getByRole('textbox', { name: 'Document name' }).fill('发布验收.md');
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  await page.reload();
  await showView(page, 'Preview', isMobile);
  await expect(page.getByRole('heading', { name: '发布验收', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Document name' })).toHaveValue('发布验收.md');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Markdown (.md)' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe('发布验收.md');
  expect(await readFile((await file.path())!, 'utf8')).toBe(source);
  await page.screenshot({ path: info.outputPath('workbench.png'), fullPage: true });
});

test('命令菜单键盘路径与对话框焦点', async ({ page }) => {
  await ready(page);
  await page.getByRole('textbox', { name: 'Markdown source' }).press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog', { name: 'Commands and shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Search commands and documents' })).toBeFocused();
  await page.getByRole('combobox', { name: 'Search commands and documents' }).fill('New document');
  await page.getByRole('combobox', { name: 'Search commands and documents' }).press('Enter');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText('Document created', { exact: true })).toBeVisible();
  const linkButton = page.getByRole('button', { name: 'Link', exact: true });
  await linkButton.focus();
  await linkButton.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Insert link' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Insert link' })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Link', exact: true })).toBeFocused();
});

test('备份再导入创建独立副本', async ({ page }) => {
  await ready(page);
  await replaceMarkdown(page, 'Markdown source', '# 备份往返\n\n唯一内容');
  const downloaded = page.waitForEvent('download');
  await command(page, 'Back up all documents and history');
  const backup = await downloaded;
  const path = (await backup.path())!;
  const content = await readFile(path, 'utf8');
  expect(content).toContain('备份往返');
  const chooser = page.waitForEvent('filechooser');
  await command(page, 'Import workspace backup');
  await (
    await chooser
  ).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(content) });
  await expect(
    page.getByText(
      'Backup imported as independent copies. Existing documents were not overwritten.',
      { exact: true },
    ),
  ).toBeVisible();
  const expand = page.getByRole('button', { name: 'Expand sidebar' });
  if (await expand.isVisible()) await expand.click();
  await expect(page.getByRole('button', { name: 'Documents 2', exact: true })).toBeVisible();
});

test('扩展渲染与非法图表局部回退', async ({ page, isMobile }) => {
  await ready(page);
  await replaceMarkdown(
    page,
    'Markdown source',
    '# 扩展验收\n\n公式 $x^2$\n\n```mermaid\nflowchart LR\n A[写作] --> B[预览]\n```',
  );
  await showView(page, 'Preview', isMobile);
  await expect(page.locator('.katex')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Mermaid diagram' })).toBeVisible();
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(
    page,
    'Markdown source',
    '# 正文仍然可用\n\n```mermaid\nnot-a-diagram\n```',
  );
  await showView(page, 'Preview', isMobile);
  await expect(page.getByText('Could not render diagram', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '正文仍然可用' })).toBeVisible();
});

test('中英文界面切换并记住选择', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Switch interface language to Chinese' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await expect(page.getByRole('button', { name: '导出', exact: true })).toBeVisible();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await expect(page.getByRole('button', { name: '导出', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '切换界面语言为英文' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
});

test.describe('English defaults', () => {
  test.use({ locale: 'zh-CN' });

  test('uses English UI and templates regardless of browser language', async ({
    page,
    isMobile,
  }, info) => {
    await ready(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('textbox', { name: 'Document name' })).toHaveValue(
      'Getting started.md',
    );
    await showView(page, 'Preview', isMobile);
    await expect(
      page.getByRole('heading', { name: 'Give your ideas room to grow.' }),
    ).toBeVisible();
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.replace('中文', '')).not.toMatch(/[\u3400-\u9fff]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await page.screenshot({ path: info.outputPath('welcome.png'), fullPage: true });
    await openCommands(page);
    await page
      .getByRole('combobox', { name: 'Search commands and documents' })
      .fill('NEW DOCUMENT');
    await page.getByRole('combobox', { name: 'Search commands and documents' }).press('Enter');
    await expect(page.getByRole('textbox', { name: 'Document name' })).toHaveValue('Untitled.md');
    await expect(page.getByText('0 words', { exact: false })).toBeVisible();
    await openPanel(page, 'Version history');
    await expect(page.getByRole('region', { name: 'Version history' })).toBeVisible();
    const updatedBodyText = await page.locator('body').innerText();
    expect(updatedBodyText.replace('中文', '')).not.toMatch(/[\u3400-\u9fff]/);
  });
});

test('Desktop Markdown commands and responsive outline navigation', async ({ page, isMobile }) => {
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  // Android emulation does not reproduce a physical/IME Enter key.
  // Desktop commands are checked here; outline navigation is checked on every project.
  if (!isMobile) {
    await replaceMarkdown(page, 'Markdown source', '- first');
    await input.press('End');
    await input.press('Enter');
    await expect(input).toContainText('- first');
    await input.pressSequentially('second');
    await expect(page.locator('.markdown-body li')).toHaveText(['first', 'second']);
    await input.press('ControlOrMeta+z');
    await expect(page.locator('.markdown-body')).not.toContainText('second');

    await replaceMarkdown(page, 'Markdown source', 'website');
    await expect(page.locator('.markdown-body')).toHaveText('website');
    await input.press('ControlOrMeta+a');
    await expect
      .poll(() => page.evaluate(() => document.getSelection()?.toString()))
      .toBe('website');
    await input.evaluate((element) => {
      const data = new DataTransfer();
      data.setData('text/plain', 'https://example.com');
      // Firefox clears clipboardData in a synthetic ClipboardEvent constructor.
      // Supply test data explicitly; this tests URL-paste handling, not OS permissions.
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: data });
      element.dispatchEvent(event);
    });
    await expect(page.locator('.markdown-body a')).toHaveAttribute('href', 'https://example.com');
  }
  await replaceMarkdown(page, 'Markdown source', '# Repeated\n\n## Repeated\n\n## Last');
  await openPanel(page, 'Document outline');
  const outline = page.getByRole('navigation', { name: 'Document outline' });
  await expect(outline.locator('.outline-jump')).toHaveText(['Repeated', 'Repeated', 'Last']);
  await outline.getByRole('button', { name: 'Last', exact: true }).click();
  await expect(input).toBeFocused();
  await expect(outline.getByRole('button', { name: 'Last', exact: true })).toHaveAttribute(
    'aria-current',
    'location',
  );
  const ids = await page
    .locator('.markdown-body h1, .markdown-body h2')
    .evaluateAll((nodes) => nodes.map((node) => node.id));
  expect(new Set(ids).size).toBe(3);
});

test('writing aids: rich paste, table keys, word stats, goals, and typewriter mode', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Table navigation uses a hardware Tab key.');
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await replaceMarkdown(page, 'Markdown source', 'Intro');
  await input.press('ControlOrMeta+End');
  await input.evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<h2>Shopping</h2><p>Buy <strong>fresh</strong> fruit from <a href="https://example.com">the market</a>.</p><table><tr><th>Item</th><th>Qty</th></tr><tr><td>Apple</td><td>3</td></tr></table>',
    );
    data.setData('text/plain', 'Shopping Buy fresh fruit');
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: data });
    element.dispatchEvent(event);
  });
  const preview = page.locator('.markdown-body');
  await expect(preview.getByRole('heading', { name: 'Shopping' })).toBeVisible();
  await expect(preview.locator('strong')).toHaveText('fresh');
  await expect(preview.getByRole('link', { name: 'the market' })).toHaveAttribute(
    'href',
    'https://example.com',
  );
  await expect(preview.locator('td')).toHaveText(['Apple', '3']);

  // Tab walks the cells and adds a row at the end; Enter twice leaves the table.
  await page.locator('.cm-line', { hasText: 'Apple' }).click();
  await input.press('Home');
  await input.press('Tab');
  await input.press('Tab');
  await input.pressSequentially('Pear');
  await input.press('Tab');
  await input.pressSequentially('5');
  await input.press('Enter');
  await input.press('Enter');
  await input.pressSequentially('Done');
  await expect(preview.locator('td')).toHaveText(['Apple', '3', 'Pear', '5']);
  await expect(preview.locator('p').last()).toHaveText('Done');
  await expect(page.locator('.cm-line', { hasText: 'Pear' })).toHaveText('| Pear  | 5   |');

  const status = page.locator('.statusbar');
  await expect(status).toContainText('15 words');
  await expect(status).toContainText('1 min read');
  await input.press('ControlOrMeta+a');
  await expect(status).toContainText('Selected: 15 words');
  await input.press('ControlOrMeta+End');

  await page.getByRole('button', { name: 'Set a word goal' }).click();
  await page.getByLabel('Word goal for this document').fill('10');
  await page.getByLabel('Word goal for this document').press('Enter');
  await expect(page.getByRole('button', { name: '15 of 10 words' })).toContainText('100%');
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '15 of 10 words' })).toBeVisible();

  await command(page, 'Turn on typewriter scrolling');
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Typewriter scrolling' }),
  ).toHaveAttribute('aria-checked', 'true');
});

test('edits typed right before a reload are kept', async ({ page }) => {
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await replaceMarkdown(page, 'Markdown source', '# Kept\n\nTyped just before leaving');
  // Reload at once, inside the autosave delay.
  await page.reload();
  await expect(page.getByText('Restored unsaved edits to Getting started.md.')).toBeVisible();
  await expect(input).toContainText('Typed just before leaving');
  await expect(page.getByRole('status').getByText('All changes saved locally')).toBeVisible();
  await page.reload();
  await expect(input).toContainText('Typed just before leaving');
});

async function pasteImage(page: Page) {
  await page
    .getByRole('textbox', { name: 'Markdown source', exact: true })
    .evaluate(async (element) => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 20;
      canvas.getContext('2d')!.fillRect(0, 0, 40, 20);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((value) => resolve(value!), 'image/png'),
      );
      const data = new DataTransfer();
      data.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: data });
      element.dispatchEvent(event);
    });
}

test('pasted images are stored locally and exported with the document', async ({
  page,
  isMobile,
}) => {
  await ready(page);
  await replaceMarkdown(page, 'Markdown source', '# Images\n\n');
  await pasteImage(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await expect(input).toContainText(/!\[shot\]\(assets\/[a-f0-9]{16}\.png\)/);
  const image = page.locator('.markdown-body img');
  await expect(image).toHaveAttribute('src', /^blob:/);
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(image).toHaveAttribute('src', /^blob:/);
  await showView(page, 'Preview', isMobile);
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(40);

  const exportMenu = page.getByRole('button', { name: 'Export', exact: true });
  let downloaded = page.waitForEvent('download');
  await exportMenu.click();
  await page.getByRole('menuitem', { name: 'Markdown with images (.zip)' }).click();
  const zip = await readFile((await (await downloaded).path())!);
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.toString('latin1')).toMatch(/assets\/[a-f0-9]{16}\.png/);

  downloaded = page.waitForEvent('download');
  await exportMenu.click();
  await page.getByRole('menuitem', { name: 'HTML page (.html)' }).click();
  const htmlFile = await downloaded;
  // WebKit on Linux replaces spaces in download names with underscores.
  expect(htmlFile.suggestedFilename()).toMatch(/^Getting[ _]started\.html$/);
  const html = await readFile((await htmlFile.path())!, 'utf8');
  expect(html).toMatch(/<h1 id="[a-z-]*images">Images<\/h1>/);
  expect(html).toContain('src="data:image/png;base64,');
  expect(html).not.toContain('data-source-line');

  downloaded = page.waitForEvent('download');
  await exportMenu.click();
  await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
  const docx = await readFile((await (await downloaded).path())!);
  expect(docx.readUInt32LE(0)).toBe(0x04034b50);
  // The pasted image is embedded, not linked.
  expect(docx.toString('latin1')).toContain('word/media/image1.png');
  expect(docx.toString('latin1')).toContain('descr="shot"');

  downloaded = page.waitForEvent('download');
  await command(page, 'Back up all documents and history');
  const backup = JSON.parse(await readFile((await (await downloaded).path())!, 'utf8'));
  expect(backup.version).toBe(2);
  expect(backup.assets).toHaveLength(1);
});

test('formatting shortcuts toggle Markdown markers', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Hardware keyboard shortcuts are a desktop feature.');
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await replaceMarkdown(page, 'Markdown source', 'hello');
  await input.press('ControlOrMeta+a');
  await input.press('ControlOrMeta+b');
  await expect(page.locator('.markdown-body strong')).toHaveText('hello');
  await input.press('ControlOrMeta+b');
  await expect(page.locator('.markdown-body strong')).toHaveCount(0);
  await input.press('ControlOrMeta+i');
  await expect(page.locator('.markdown-body em')).toHaveText('hello');
  await replaceMarkdown(page, 'Markdown source', 'one\ntwo');
  await input.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Numbered list', exact: true }).click();
  await expect(page.locator('.markdown-body ol li')).toHaveText(['one', 'two']);
});

test('share links open a read-only copy that recipients can save', async ({ page, browser }) => {
  await ready(page);
  await replaceMarkdown(page, 'Markdown source', '# Shared note\n\nHello **friend** 你好');
  await page.getByRole('button', { name: 'Share read-only link', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Share link' });
  await expect(field).toHaveValue(/#share=[A-Za-z0-9_-]+$/);
  const url = await field.inputValue();
  await page.getByRole('button', { name: 'Close share dialog' }).click();

  const recipient = await browser.newContext();
  const other = await recipient.newPage();
  await other.goto(url);
  const shared = other.getByRole('region', { name: 'Shared document' });
  await expect(shared.getByRole('heading', { name: 'Shared note' })).toBeVisible();
  await expect(shared.getByText('Read only')).toBeVisible();
  await shared.getByRole('button', { name: 'Save a copy' }).click();
  await expect(shared).not.toBeVisible();
  await expect(other).toHaveURL(/\/#\/doc\/[\w-]+$/);
  await expect(other.getByRole('textbox', { name: 'Document name' })).toHaveValue(
    'Getting started.md',
  );
  await expect(other.getByRole('textbox', { name: 'Markdown source' })).toContainText('你好');
  await recipient.close();
});

test('damaged share links explain what went wrong', async ({ page }) => {
  await page.goto('/#share=not-a-real-document');
  await expect(page.getByText('This share link is incomplete or damaged.')).toBeVisible();
  await page.getByRole('button', { name: 'Close shared document' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeVisible();
});

test('the installed app shell loads offline', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service worker offline emulation is Chromium-only here.');
  await ready(page);
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeVisible();
  // Role queries skip the hidden preview on phones; check the rendered DOM instead.
  await expect(page.locator('.markdown-body h1')).toHaveText('Give your ideas room to grow.');
  // Dialogs that load on first use are part of the offline shell too.
  await command(page, 'Storage and backup');
  await expect(page.getByRole('dialog', { name: 'Storage and backup' })).toBeVisible();
  await context.setOffline(false);
});

test('document links, Back/Forward, and the command menu document search', async ({ page }) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  await expect(page).toHaveURL(/#\/doc\/[\w-]+$/);
  const first = page.url();

  await command(page, 'New document');
  await expect(name).toHaveValue('Untitled.md');
  await replaceMarkdown(page, 'Markdown source', 'Notes about the quarterly zeppelin budget.');
  await name.fill('Planning.md');
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(first);
  const second = page.url();
  await expect(page).toHaveTitle('Planning.md · MarkEdit');

  await page.goBack();
  await expect(name).toHaveValue('Getting started.md');
  await expect(page).toHaveURL(first);
  await page.goForward();
  await expect(name).toHaveValue('Planning.md');

  // A bookmarked document opens directly after a reload.
  await page.goto(first);
  await page.reload();
  await expect(name).toHaveValue('Getting started.md');

  // Content search finds the other document and shows where it matched.
  await openCommands(page);
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill('zeppelin');
  const result = page.getByRole('option', { name: /Planning\.md/ });
  await expect(result).toContainText('zeppelin budget');
  await expect(result).toHaveAttribute('aria-selected', 'true');
  await search.press('Enter');
  await expect(name).toHaveValue('Planning.md');
  await expect(page).toHaveURL(second);

  // Arrow keys move through results; an unknown link explains itself.
  await openCommands(page);
  await search.fill('');
  await search.press('End');
  await expect(page.getByRole('option', { name: /Getting started\.md/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await search.press('Escape');
  await page.goto(first.replace(/#.*/, '#/doc/missing-document'));
  await expect(
    page.getByText('That document is no longer available', { exact: false }),
  ).toBeVisible();
  await expect(name).toHaveValue('Planning.md');
});

test('Back and Forward pressed in quick succession end on the right document', async ({ page }) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  await page.locator('input[type="file"][accept*=".md"]').setInputFiles([
    { name: 'One.md', mimeType: 'text/markdown', buffer: Buffer.from('# One') },
    { name: 'Two.md', mimeType: 'text/markdown', buffer: Buffer.from('# Two') },
  ]);
  await expect(name).toHaveValue('One.md');
  const one = page.url();
  await command(page, 'Two.md');
  await expect(name).toHaveValue('Two.md');
  await expect(page).not.toHaveURL(one);
  const two = page.url();

  // Forward the moment One shows, while the app is still finishing the switch.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const input = document.querySelector<HTMLInputElement>('[aria-label="Document name"]')!;
        const watch = () => {
          if (input.value !== 'One.md') return void setTimeout(watch);
          history.forward();
          resolve();
        };
        history.back();
        watch();
      }),
  );
  await expect(page).toHaveURL(two);
  await expect(name).toHaveValue('Two.md');

  // Both at once: the switch to One is overtaken before it finishes.
  await page.evaluate(() => {
    window.addEventListener('popstate', () => setTimeout(() => history.forward()), { once: true });
    history.back();
  });
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(two);
  await expect(name).toHaveValue('Two.md');
  // The history is intact: one step back is still One.
  await page.goBack();
  await expect(name).toHaveValue('One.md');
  await expect(page).toHaveURL(one);
});

test('Markdown files open from the file input and by drag and drop', async ({ page }) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  await page.locator('input[type="file"][accept*=".md"]').setInputFiles([
    { name: 'alpha.md', mimeType: 'text/markdown', buffer: Buffer.from('# Alpha') },
    { name: 'beta.md', mimeType: 'text/markdown', buffer: Buffer.from('# Beta') },
  ]);
  await expect(page.getByText('Opened 2 files', { exact: true })).toBeVisible();
  await expect(name).toHaveValue('alpha.md');

  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['# Dropped\n\nfrom disk'], 'dropped.md', { type: 'text/markdown' }));
    data.items.add(new File(['zip'], 'archive.zip', { type: 'application/zip' }));
    const target = document.querySelector('.cm-content')!;
    for (const type of ['dragenter', 'dragover', 'drop'])
      target.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      );
  });
  await expect(name).toHaveValue('dropped.md');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('from disk');
  await expect(page.getByRole('alert')).toContainText('1 file was skipped');
});

test('storage dialog backs up and the reminder appears after a week of edits', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('markedit-backup'))
      localStorage.setItem(
        'markedit-backup',
        JSON.stringify({
          firstSeenAt: Date.now() - 10 * 864e5,
          lastBackupAt: null,
          snoozedUntil: 0,
        }),
      );
  });
  await ready(page);
  await replaceMarkdown(page, 'Markdown source', '# Edited');
  await command(page, 'Save current document');
  const reminder = page.getByRole('status').filter({ hasText: 'Download a backup' });
  await expect(reminder).toBeVisible();

  await command(page, 'Storage and backup');
  const dialog = page.getByRole('dialog', { name: 'Storage and backup' });
  await expect(dialog).toContainText('No backup yet');
  await expect(dialog).toContainText(/1 document/);
  const downloaded = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Back up now' }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^markedit-backup-.*\.json$/);
  await expect(dialog).toContainText('Last backup:');
  await expect(reminder).not.toBeVisible();
  await dialog.getByRole('button', { name: 'Close storage and backup' }).click();
  await expect(dialog).not.toBeVisible();
});

test('linked files are written on save and reloaded when changed on disk', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'The File System Access API is Chromium-only.');
  // Real pickers cannot be driven from tests; hand back files from the origin-private file system.
  await page.addInitScript(() => {
    const file = async (name: string, text?: string) => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(name, { create: true });
      if (text !== undefined) {
        const writable = await handle.createWritable();
        await writable.write(text);
        await writable.close();
      }
      return handle;
    };
    Object.assign(window, {
      showOpenFilePicker: async () => [await file('linked.md')],
      showSaveFilePicker: async () => file('saved-as.md', ''),
      __writeDisk: (name: string, text: string) => file(name, text),
      __readDisk: async (name: string) => (await (await file(name)).getFile()).text(),
    });
  });
  await ready(page);
  await page.evaluate(() =>
    (window as unknown as { __writeDisk: (n: string, t: string) => Promise<unknown> }).__writeDisk(
      'linked.md',
      '# On disk',
    ),
  );
  const readDisk = (name: string) =>
    page.evaluate(
      (file) =>
        (window as unknown as { __readDisk: (n: string) => Promise<string> }).__readDisk(file),
      name,
    );
  const name = page.getByRole('textbox', { name: 'Document name' });

  await command(page, 'Open Markdown files…');
  await expect(name).toHaveValue('linked.md');
  const chip = page.getByRole('button', { name: /Linked to linked\.md/ });
  await expect(chip).toBeVisible();

  await replaceMarkdown(page, 'Markdown source', '# Edited in MarkEdit');
  await expect(page.getByRole('button', { name: /linked\.md is behind/ })).toBeVisible();
  await command(page, 'Save current document');
  await expect(page.getByText('Saved to linked.md', { exact: true })).toBeVisible();
  expect(await readDisk('linked.md')).toBe('# Edited in MarkEdit');
  await expect(chip).toBeVisible();

  // Opening the same file again after an outside edit reloads it in place.
  await page.evaluate(() =>
    (window as unknown as { __writeDisk: (n: string, t: string) => Promise<unknown> }).__writeDisk(
      'linked.md',
      '# Changed elsewhere',
    ),
  );
  await command(page, 'Open Markdown files…');
  await expect(page.getByText('Reloaded linked.md from disk', { exact: false })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText(
    'Changed elsewhere',
  );

  await command(page, 'Save to file…');
  await expect(page.getByText('Saved to saved-as.md', { exact: true })).toBeVisible();
  expect(await readDisk('saved-as.md')).toBe('# Changed elsewhere');
  await command(page, 'Stop syncing with file');
  await expect(page.getByRole('button', { name: /saved-as\.md/ })).not.toBeVisible();
});

async function openLibrary(page: Page) {
  const library = page.getByRole('complementary', { name: 'Document library' });
  if (!(await library.isVisible()))
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
  return library;
}

test('documents are pinned, tagged, sorted, and handled in bulk', async ({ page }) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  for (const title of ['Apples.md', 'Roadmap.md']) {
    await command(page, 'New document');
    await replaceMarkdown(page, 'Markdown source', `# ${title}`);
    await name.fill(title);
    await command(page, 'Save current document');
    await expect(page).toHaveTitle(`${title} · MarkEdit`);
  }

  let library = await openLibrary(page);
  const rowMenu = (doc: string) =>
    library.getByRole('button', { name: `Actions for ${doc}`, exact: true });
  await rowMenu('Getting started.md').click();
  await page.getByRole('menuitem', { name: 'Pin', exact: true }).click();
  await expect(library.getByText('Pinned', { exact: true })).toBeVisible();

  await rowMenu('Roadmap.md').click();
  await page.getByRole('menuitem', { name: 'Edit tags…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tags for Roadmap.md' });
  await dialog.getByRole('textbox', { name: 'New tag' }).fill('#work');
  await dialog.getByRole('button', { name: 'Save tags' }).click();
  await expect(dialog).toBeHidden();
  await expect(library.locator('.document-tags')).toHaveText(['work']);

  // Tags and pins survive a reload.
  await page.reload();
  library = await openLibrary(page);
  const filter = library.getByRole('group', { name: 'Filter by tag' });
  await filter.getByRole('button', { name: 'work 1' }).click();
  await expect(library.getByRole('button', { name: 'Getting started.md' })).toHaveCount(0);
  await expect(library.getByRole('button', { name: /Roadmap\.md/ }).first()).toBeVisible();
  await filter.getByRole('button', { name: 'All', exact: true }).click();

  const titles = library.locator('.document-title');
  await expect(titles).toHaveText(['Getting started.md', 'Roadmap.md', 'Apples.md']);
  await library.getByRole('button', { name: 'Sort documents' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Name' }).click();
  await expect(titles).toHaveText(['Getting started.md', 'Apples.md', 'Roadmap.md']);

  // Several documents at once: tag, export, and move to the trash.
  await library.getByRole('button', { name: 'Select documents' }).click();
  await library.getByRole('checkbox', { name: 'Select all' }).check();
  const bulk = library.getByRole('toolbar', { name: 'Selected documents' });
  await expect(bulk).toContainText('3 selected');
  await bulk.getByRole('button', { name: 'Edit tags…' }).click();
  const many = page.getByRole('dialog', { name: 'Tags for 3 documents' });
  await many.getByRole('textbox', { name: 'New tag' }).fill('2026');
  await many.getByRole('button', { name: 'Save tags' }).click();
  await expect(filter.getByRole('button', { name: '2026 3' })).toBeVisible();

  const downloaded = page.waitForEvent('download');
  await bulk.getByRole('button', { name: 'Export selected as .zip' }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^markedit-\d{4}-\d{2}-\d{2}\.zip$/);

  await library.getByRole('checkbox', { name: 'Select all' }).uncheck();
  await library.getByRole('checkbox', { name: /Apples\.md/ }).check();
  await bulk.getByRole('button', { name: 'Move selected to trash' }).click();
  await expect(page.getByText('Moved to trash.', { exact: false })).toBeVisible();
  await expect(library.getByRole('button', { name: /Trash 1/ })).toBeVisible();
});

test('[[links]] complete document names and open the linked document', async ({
  page,
  isMobile,
}) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  await command(page, 'New document');
  await name.fill('Roadmap.md');
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  const roadmap = page.url();
  await page.goBack();
  await expect(name).toHaveValue('Getting started.md');

  const source = page.getByRole('textbox', { name: 'Markdown source' });
  await replaceMarkdown(page, 'Markdown source', 'See ');
  await source.press('ControlOrMeta+End');
  await source.pressSequentially('[[road');
  await page.getByRole('option', { name: 'Roadmap' }).click();
  await source.pressSequentially(' next');
  await expect(source).toContainText('See [[Roadmap]] next');

  await showView(page, 'Preview', isMobile);
  await page.getByRole('link', { name: 'Roadmap', exact: true }).click();
  await expect(name).toHaveValue('Roadmap.md');
  await expect(page).toHaveURL(roadmap);
});

test('[[links#headings]] complete headings and open the document there', async ({
  page,
  isMobile,
}) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  const filler = 'A paragraph.\n\n'.repeat(60);
  await page.locator('input[type="file"][accept*=".md"]').setInputFiles([
    { name: 'Start.md', mimeType: 'text/markdown', buffer: Buffer.from('See ') },
    {
      name: 'Roadmap.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(`# Roadmap\n\n[[#Later on]]\n\n${filler}## Later on\n\n${filler}`),
    },
  ]);
  await expect(name).toHaveValue('Start.md');
  await source.click();
  await source.press('ControlOrMeta+End');
  await source.pressSequentially('[[Roadmap#la');
  await page.getByRole('option', { name: 'Later on' }).click();
  await source.pressSequentially(' and [[Roadmap#Gone]]');
  await expect(source).toContainText('See [[Roadmap#Later on]] and [[Roadmap#Gone]]');

  await showView(page, 'Preview', isMobile);
  const preview = page.locator('.markdown-body');
  const heading = preview.getByRole('heading', { name: 'Later on' });
  await preview.getByRole('link', { name: 'Roadmap › Later on' }).click();
  await expect(name).toHaveValue('Roadmap.md');
  await expect(heading).toBeInViewport();
  await expect(page).toHaveURL(/#\/doc\/[^/]+\/Later%20on$/);
  if (!isMobile) await expect(source.getByText('## Later on')).toBeInViewport();

  // The address keeps the heading: reload lands there, and so does a link within the document.
  await page.reload();
  // Phones start with the editor, which is at the heading too.
  await expect(isMobile ? source.getByText('## Later on') : heading).toBeInViewport();
  await showView(page, 'Preview', isMobile);
  await page.locator('.preview-scroll').evaluate((element) => element.scrollTo(0, 0));
  await expect(heading).not.toBeInViewport();
  await preview.getByRole('link', { name: 'Later on' }).click();
  await expect(heading).toBeInViewport();

  await page.goBack();
  await expect(name).toHaveValue('Start.md');
  await preview.getByRole('link', { name: 'Roadmap › Gone' }).click();
  await expect(name).toHaveValue('Roadmap.md');
  await expect(page.getByText('There is no heading “Gone” in this document.')).toBeVisible();
});

test('clicking a [[link]] to a missing document creates it', async ({ page, isMobile }) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  await replaceMarkdown(page, 'Markdown source', 'Then [[Next steps|what follows]].');
  await showView(page, 'Preview', isMobile);
  const link = page.locator('.markdown-body').getByRole('link', { name: 'what follows' });
  await expect(link).toHaveAttribute('title', 'Create “Next steps”');
  await link.click();
  await expect(name).toHaveValue('Next steps.md');
  // Ready to write, on phones too.
  await expect(source).toBeVisible();
  await expect(source).toBeFocused();
  await expect(source).toContainText('# Next steps');
  await page.keyboard.insertText('First, rest.');
  await expect(source.locator('.cm-line')).toHaveText(['# Next steps', '', 'First, rest.']);

  // The link now opens that document instead of creating another.
  await page.goBack();
  await expect(name).toHaveValue('Getting started.md');
  await showView(page, 'Preview', isMobile);
  await expect(link).toHaveAttribute('href', /^#\/doc\//);
  await link.click();
  await expect(name).toHaveValue('Next steps.md');
});

test('backlinks list linking documents, and renaming offers to update links', async ({
  page,
  isMobile,
}) => {
  await ready(page);
  const name = page.getByRole('textbox', { name: 'Document name' });
  await command(page, 'New document');
  await name.fill('Roadmap.md');
  await command(page, 'Save current document');
  await expect(page.getByText('Document saved', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(name).toHaveValue('Getting started.md');
  await replaceMarkdown(page, 'Markdown source', 'See [[Roadmap]] soon.');
  await command(page, 'Save current document');

  await showView(page, 'Preview', isMobile);
  await page.getByRole('link', { name: 'Roadmap', exact: true }).click();
  await expect(name).toHaveValue('Roadmap.md');
  await page.getByRole('button', { name: '1 backlink' }).click();
  await expect(page.getByRole('menuitem', { name: 'Getting started.md' })).toBeVisible();
  await page.keyboard.press('Escape');

  await name.fill('Plan 2027.md');
  await name.press('Enter');
  await expect(page.getByText('1 link in 1 document still points to “Roadmap.md”.')).toBeVisible();
  await page.getByRole('button', { name: 'Update links' }).click();
  await expect(page.getByText('Updated 1 link.')).toBeVisible();
  await expect(page.getByRole('button', { name: '1 backlink' })).toBeVisible();

  await page.getByRole('button', { name: '1 backlink' }).click();
  await page.getByRole('menuitem', { name: 'Getting started.md' }).click();
  await expect(name).toHaveValue('Getting started.md');
  await showView(page, 'Edit', isMobile);
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText(
    'See [[Plan 2027]] soon.',
  );
});

test('on phones the formatting toolbar sits above the keyboard', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The on-screen keyboard is a phone feature.');
  await ready(page);
  const size = page.viewportSize()!;
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  const toolbar = page.getByRole('group', { name: 'Text formatting' });
  await source.click();
  // Chrome for Android shrinks the page while the keyboard is open.
  await page.setViewportSize({ width: size.width, height: 420 });
  await expect(page.locator('.app')).toHaveClass(/keyboard-open/);
  const box = (await toolbar.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(420 - 2);
  expect(box.y + box.height).toBeLessThanOrEqual(420 + 1);
  await expect(page.getByRole('textbox', { name: 'Document name' })).toBeInViewport();

  await page.setViewportSize(size);
  await expect(page.locator('.app')).not.toHaveClass(/keyboard-open/);
  expect((await toolbar.boundingBox())!.y).toBeLessThan(200);
});
