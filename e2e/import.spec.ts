import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createZip } from '../src/lib/zip';
import { showView } from './helpers';

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const VAULT: Record<string, string | Buffer> = {
  'Index.md': '# Index\n\nSee [the plan](Work/Plan.md).\n\n![[photo.png]]\n',
  'Work/Plan.md': '---\ntags: [work]\n---\n# Plan\n\n![shot](../media/photo.png)\n',
  'media/photo.png': PIXEL,
  '.obsidian/app.json': '{}',
};
const zipOf = (files: Record<string, string | Buffer>) =>
  Buffer.from(
    createZip(Object.entries(files).map(([name, data]) => ({ name, data: Buffer.from(data) }))),
  );

async function openImport(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Import folder or .zip…' }).click();
  return page.getByRole('dialog', { name: 'Import notes' });
}

test('a .zip of notes imports with its folders, images, and links', async ({
  page,
  isMobile,
}, testInfo) => {
  const dialog = await openImport(page);
  await dialog.locator('input[data-import="archive"]').setInputFiles({
    name: 'My vault.zip',
    mimeType: 'application/zip',
    buffer: zipOf(VAULT),
  });
  await expect(dialog.getByText('2 documents · 1 folder · 1 image')).toBeVisible();
  const folder = dialog.getByRole('textbox', { name: 'Import into folder' });
  await expect(folder).toHaveValue('My vault');
  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.import-dialog')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }
  await folder.fill('Notes');
  await dialog.getByRole('button', { name: 'Import 2 documents' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Imported 2 documents', { exact: true })).toBeVisible();

  const name = page.getByRole('textbox', { name: 'Document name' });
  await expect(name).toHaveValue('Index.md');
  await showView(page, 'Preview', isMobile);
  const preview = page.locator('.markdown-body');
  await expect
    .poll(() => preview.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1);
  await preview.getByRole('link', { name: 'the plan' }).click();
  await expect(name).toHaveValue('Plan.md');
  await expect(preview.locator('img')).toHaveAttribute('src', /^blob:/);
});

test('a folder imports, and an exported .zip comes back the same', async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, 'Folder pickers and bulk export are covered on desktop.');
  const root = testInfo.outputPath('Vault');
  for (const [path, data] of Object.entries(VAULT)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
  }
  const dialog = await openImport(page);
  await dialog.locator('input[data-import="folder"]').setInputFiles(root);
  await expect(dialog.getByRole('textbox', { name: 'Import into folder' })).toHaveValue('Vault');
  await dialog.getByRole('button', { name: 'Import 2 documents' }).click();
  await expect(page.getByText('Imported 2 documents', { exact: true })).toBeVisible();

  const library = page.getByRole('complementary').first();
  await library.getByRole('button', { name: 'Select documents' }).click();
  await library.getByRole('checkbox', { name: /Plan\.md/ }).check();
  const downloaded = page.waitForEvent('download');
  await library.getByRole('button', { name: 'Export selected as .zip' }).click();
  const zip = await readFile((await (await downloaded).path())!);
  expect(zip.toString('latin1')).toContain('Vault/Work/Plan.md');
  expect(zip.toString('latin1')).toMatch(/!\[shot\]\(\.\.\/\.\.\/assets\/[a-f0-9]{16}\.png\)/);

  // Dropping it anywhere offers the same import.
  await page.evaluate((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'back.zip', { type: 'application/zip' }));
    for (const type of ['dragenter', 'dragover', 'drop'])
      document
        .querySelector('.cm-content')!
        .dispatchEvent(
          new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
        );
  }, Array.from(zip));
  await expect(dialog.getByText('1 document · 1 folder · 1 image')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});

test('a file that is not a .zip is explained', async ({ page }) => {
  const dialog = await openImport(page);
  await dialog.locator('input[data-import="archive"]').setInputFiles({
    name: 'broken.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('nope'),
  });
  await expect(dialog.getByRole('alert')).toContainText('Could not open the .zip');
});
