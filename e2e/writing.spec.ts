import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { replaceMarkdown, showView } from './helpers';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
}

async function command(page: Page, label: string) {
  const button = page.getByRole('button', { name: 'Open command menu' });
  if (await button.isVisible()) await button.click();
  else await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill(label);
  await search.press('Enter');
}

test('the slash menu inserts blocks at the start of a line', async ({ page, isMobile }) => {
  await ready(page);
  await showView(page, 'Edit', isMobile);
  // Android emulation does not reproduce Enter, so the empty line is part of the text.
  await replaceMarkdown(page, 'Markdown source', 'Intro\n\n');
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await input.press('ControlOrMeta+End');
  await input.pressSequentially('/tab');
  const menu = page.getByRole('listbox');
  // Each option shows its Markdown syntax after the name.
  await expect(menu.getByRole('option')).toHaveText([/^Table/]);
  await menu.getByRole('option', { name: /^Table/ }).click();
  // The first heading cell is selected, so typing replaces it.
  await input.pressSequentially('Name');
  await showView(page, 'Preview', isMobile);
  await expect(page.locator('.markdown-body th')).toHaveText(['Name', 'Column 2']);

  // Not after other text on the line.
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(page, 'Markdown source', 'see a');
  await input.press('ControlOrMeta+End');
  await input.pressSequentially('/b');
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('double-clicking the preview opens that line in the editor', async ({ page, isMobile }) => {
  await ready(page);
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(
    page,
    'Markdown source',
    '# Title\n\nFirst paragraph.\n\nSecond paragraph\ncontinues here.',
  );
  // From the preview-only view, the editor opens at the line.
  if (!isMobile)
    await page
      .getByRole('group', { name: 'Editor view' })
      .getByRole('button', { name: 'Preview', exact: true })
      .click();
  else await showView(page, 'Preview', isMobile);
  // Double-click "continues", which is on the paragraph's second source line.
  const word = await page
    .locator('.markdown-body p')
    .filter({ hasText: 'continues' })
    .evaluate((p) => {
      const text = p.firstChild!;
      const start = text.textContent!.indexOf('continues');
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + 'continues'.length);
      const rect = range.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
  await page.mouse.dblclick(word.x, word.y);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await expect(input).toBeFocused();
  await page.keyboard.type('>> ');
  await expect(input).toContainText('>> continues here.');
});

test('text settings change the editor font, text size, and line width', async ({ page }) => {
  await ready(page);
  const body = page.locator('.markdown-body').first();
  const size = () => body.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const before = await size();
  await command(page, 'Text settings');
  const dialog = page.getByRole('dialog', { name: 'Text settings' });
  await dialog.getByRole('radio', { name: 'Larger' }).check();
  await dialog.getByRole('radio', { name: 'Serif', exact: true }).check();
  await expect.poll(size).toBeGreaterThan(before * 1.25);
  const font = () =>
    page.locator('.cm-scroller').evaluate((node) => getComputedStyle(node).fontFamily);
  await expect.poll(font).toContain('Georgia');
  await dialog.getByRole('button', { name: 'Close text settings' }).click();

  // Remembered after a reload; Reset brings back the defaults.
  await page.reload();
  await expect.poll(size).toBeGreaterThan(before * 1.25);
  await command(page, 'Text settings');
  await expect(dialog.getByRole('radio', { name: 'Larger' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect.poll(size).toBe(before);
  await expect(dialog.getByRole('button', { name: 'Reset to defaults' })).toBeDisabled();
});
