import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { replaceMarkdown, showView } from './helpers';

/** Reads the stored (uncompressed) entries of the ZIP files MarkEdit writes. */
function unzip(bytes: Buffer) {
  const files = new Map<string, Buffer>();
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extra = bytes.readUInt16LE(offset + 28);
    const name = bytes.toString('utf8', offset + 30, offset + 30 + nameLength);
    const start = offset + 30 + nameLength + extra;
    files.set(name, bytes.subarray(start, start + size));
    offset = start + size;
  }
  return files;
}

// Lines are chosen so the editor's list and quote continuation cannot change them.
const SAMPLE = [
  '---',
  'title: Plan',
  '---',
  '',
  '# Report',
  '',
  'A claim[^a].',
  '',
  '```mermaid',
  'graph LR',
  'A --> B',
  '```',
  '',
  '[^a]: The source.',
  '',
  '> [!WARNING]',
  'Back up first.',
].join('\n');

test('alerts, footnotes, and front matter render and export to Word', async ({
  page,
  isMobile,
}, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(page, 'Markdown source', SAMPLE);
  await showView(page, 'Preview', isMobile);
  const preview = page.locator('.markdown-body');
  await expect(preview.locator('.front-matter dt')).toHaveText(['title']);
  await expect(preview.locator('.front-matter dd')).toHaveText(['Plan']);
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('Report');
  const alert = preview.locator('.markdown-alert-warning');
  await expect(alert).toHaveAttribute('role', 'note');
  await expect(alert.locator('.markdown-alert-title')).toHaveText('Warning');
  await expect(alert).toContainText('Back up first.');
  await expect(preview.locator('.mermaid-block svg')).toBeVisible();

  // Callout colours and the field list keep WCAG AA contrast in both themes.
  if (testInfo.project.name === 'chromium')
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark')
        await page.getByRole('button', { name: 'Switch to dark theme' }).click();
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .include('.markdown-body')
        .analyze();
      expect(
        violations.map((violation) => violation.id),
        theme,
      ).toEqual([]);
    }

  // Footnote links move within the preview and leave the address alone.
  const address = page.url();
  await preview.locator('a[data-footnote-ref]').click();
  await expect(preview.getByRole('link', { name: 'Back to reference 1' })).toBeInViewport();
  expect(page.url()).toBe(address);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = await readFile((await file.path())!);
  const files = unzip(bytes);
  const documentXml = files.get('word/document.xml')!.toString('utf8');
  expect(documentXml).toContain('<w:pStyle w:val="Heading1"/>');
  expect(documentXml).toContain('<w:footnoteReference w:id="1"/>');
  expect(documentXml).toContain('Back up first.');
  expect(files.get('word/footnotes.xml')!.toString('utf8')).toContain('The source.');
  // The diagram is embedded as a picture.
  const picture = files.get('word/media/image1.png');
  expect(picture?.readUInt32BE(0)).toBe(0x89504e47);
  if (testInfo.project.name === 'chromium') {
    await mkdir(testInfo.outputDir, { recursive: true });
    await writeFile(testInfo.outputPath('sample.docx'), bytes);
  }
});
