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
    await expect(page.getByText('0 characters', { exact: false })).toBeVisible();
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
  await expect(outline.getByRole('button')).toHaveText(['Repeated', 'Repeated', 'Last']);
  await outline.getByRole('button', { name: 'Last', exact: true }).click();
  await expect(input).toBeFocused();
  const ids = await page
    .locator('.markdown-body h1, .markdown-body h2')
    .evaluateAll((nodes) => nodes.map((node) => node.id));
  expect(new Set(ids).size).toBe(3);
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
