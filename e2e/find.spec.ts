import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openPanel, replaceMarkdown } from './helpers';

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
async function newDocument(page: Page, name: string, content: string) {
  await command(page, 'New document');
  await replaceMarkdown(page, 'Markdown source', content);
  await page.getByRole('textbox', { name: 'Document name' }).fill(name);
  await command(page, 'Save current document');
  await expect(page).toHaveTitle(`${name} · MarkEdit`);
}
const source = (page: Page) =>
  page.evaluate(() => {
    const content = document.querySelector('.cm-content') as HTMLElement & {
      cmTile: { view: { state: { doc: { toString(): string } } } };
    };
    return content.cmTile.view.state.doc.toString();
  });

test('find and replace in the open document', async ({ page, isMobile }) => {
  await ready(page);
  await newDocument(page, 'Pets.md', 'The cat sat. A Cat ran. Concatenate cats.');
  await command(page, 'Find and replace in this document');
  const panel = page.getByRole('search', { name: 'Find and replace' });
  const find = panel.getByRole('textbox', { name: 'Find' });
  await expect(find).toBeFocused();
  await find.fill('cat');
  await expect(panel).toContainText('4 matches');
  await find.press('Enter');
  await expect(panel).toContainText('1 of 4');
  await panel.getByRole('button', { name: 'Match case' }).click();
  await expect(panel.getByRole('button', { name: 'Match case' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The selected match stays selected as the options change.
  await expect(panel).toContainText('1 of 3');
  await panel.getByRole('button', { name: 'Whole word' }).click();
  await expect(panel).toContainText('1 of 1');

  const replace = panel.getByRole('textbox', { name: 'Replace', exact: true });
  await expect(replace).toBeVisible();
  await replace.fill('dog');
  await panel.getByRole('button', { name: 'Replace all' }).click();
  await expect.poll(() => source(page)).toBe('The dog sat. A Cat ran. Concatenate cats.');
  await expect(panel).toContainText('No results');

  await find.fill('(');
  await panel.getByRole('button', { name: 'Regular expression' }).click();
  await expect(panel).toContainText('Invalid pattern');

  if (!isMobile) {
    // The shortcut toggles the same panel from the editor.
    await find.press('Escape');
    await expect(panel).toBeHidden();
    await page.getByRole('textbox', { name: 'Markdown source' }).click();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(panel.getByRole('textbox', { name: 'Find' })).toBeFocused();
  }
});

test('find and replace across documents', async ({ page }, testInfo) => {
  await ready(page);
  await newDocument(page, 'Fruit.md', 'An apple a day.\n\nApples and pineapple.');
  await newDocument(page, 'Shopping.md', 'Buy apple and bread.');
  await command(page, 'Find and replace in all documents');
  const dialog = page.getByRole('dialog', { name: 'Find in all documents' });
  const find = dialog.getByRole('textbox', { name: 'Find' });
  await expect(find).toBeFocused();
  await find.fill('apple');
  await expect(dialog.getByRole('status')).toHaveText('4 matches in 2 documents');
  await dialog.getByRole('button', { name: 'Whole word' }).click();
  await expect(dialog.getByRole('status')).toHaveText('2 matches in 2 documents');
  const results = dialog.getByRole('list', { name: 'Results' });
  await expect(results.locator('mark')).toHaveText(['apple', 'apple']);

  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.find-dialog')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }

  await dialog.getByRole('textbox', { name: 'Replace with' }).fill('pear');
  await dialog.getByRole('button', { name: 'Replace all 2' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Replaced 2 matches in 2 documents')).toBeVisible();
  await expect.poll(() => source(page)).toBe('Buy pear and bread.');

  // The earlier text is kept as a version.
  await openPanel(page, 'Version history');
  await expect(page.getByRole('region', { name: 'Version history' })).toContainText('Shopping.md');

  // Results open the document at the matching line.
  await command(page, 'Find and replace in all documents');
  await find.fill('pineapple');
  await dialog.getByRole('button', { name: /^Line 3:/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle('Fruit.md · MarkEdit');
  await expect.poll(() => source(page)).toBe('An pear a day.\n\nApples and pineapple.');
});
