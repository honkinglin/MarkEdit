import { test, expect } from '@playwright/test';
import { openPanel, replaceMarkdown } from './helpers';

const source = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    (
      document.querySelector('.cm-content') as unknown as {
        cmTile: { view: { state: { doc: { toString(): string } } } };
      }
    ).cmTile.view.state.doc.toString(),
  );
const order = async (page: import('@playwright/test').Page) =>
  (await source(page)).split('\n').filter((line) => line.startsWith('#'));

test('sections move from the outline', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  await replaceMarkdown(
    page,
    'Markdown source',
    '# Plan\n\nIntro\n\n## Alpha\n\nalpha text\n\n### Alpha detail\n\nmore\n\n## Beta\n\nbeta text\n\n## Gamma\n\ngamma text',
  );
  await openPanel(page, 'Document outline');
  const outline = page.getByRole('navigation', { name: 'Document outline' });
  const items = outline.locator('.outline-jump');
  await expect(items).toHaveText(['Plan', 'Alpha', 'Alpha detail', 'Beta', 'Gamma']);
  await expect(items.nth(1)).toHaveAccessibleDescription(/Alt with the up or down arrow/);

  if (isMobile) {
    await outline.getByRole('button', { name: 'Move “Alpha” down' }).click();
  } else {
    await items.nth(1).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(items.nth(2)).toBeFocused();
  }
  await expect(items).toHaveText(['Plan', 'Beta', 'Alpha', 'Alpha detail', 'Gamma']);
  await expect(outline.getByText('Moved “Alpha” down')).toBeAttached();
  await expect
    .poll(() => order(page))
    .toEqual(['# Plan', '## Beta', '## Alpha', '### Alpha detail', '## Gamma']);
  expect(await source(page)).toContain(
    '## Alpha\n\nalpha text\n\n### Alpha detail\n\nmore\n\n## Gamma',
  );

  // The first of its siblings cannot move up; a subsection stays in its parent.
  await expect(outline.getByRole('button', { name: 'Move “Beta” up' })).toBeDisabled();
  await expect(outline.getByRole('button', { name: 'Move “Alpha detail” down' })).toBeDisabled();

  if (!isMobile) {
    // Drag Gamma above Beta.
    await items.nth(4).dragTo(items.nth(1), { targetPosition: { x: 10, y: 2 } });
    await expect(items).toHaveText(['Plan', 'Gamma', 'Beta', 'Alpha', 'Alpha detail']);
    await expect
      .poll(() => order(page))
      .toEqual(['# Plan', '## Gamma', '## Beta', '## Alpha', '### Alpha detail']);
  }
});

test('renaming a heading updates the links to it', async ({ page, isMobile }) => {
  await page.goto('/');
  const name = page.getByRole('textbox', { name: 'Document name' });
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  const file = (name: string, text: string) => ({
    name,
    mimeType: 'text/markdown',
    buffer: Buffer.from(text),
  });
  await page
    .locator('input[type="file"][accept*=".md"]')
    .setInputFiles([
      file('Roadmap.md', '# Roadmap\n\n- [Goals](#goals)\n\n## Goals\n\nSee [[#Goals]].\n'),
      file('Notes.md', 'Read [[Roadmap#Goals]] and [[Roadmap#Goals|why]].\n'),
    ]);
  await expect(name).toHaveValue('Roadmap.md');
  await openPanel(page, 'Document outline');
  const outline = page.getByRole('navigation', { name: 'Document outline' });
  const item = outline.locator('.outline-jump').nth(1);
  await expect(item).toHaveText('Goals');
  if (isMobile) await outline.getByRole('button', { name: 'Rename “Goals”' }).click();
  else await item.press('F2');
  const dialog = page.getByRole('dialog', { name: 'Rename heading' });
  const field = dialog.getByRole('textbox', { name: 'Heading' });
  await expect(field).toHaveValue('Goals');
  await expect(field).toHaveAccessibleDescription('4 links in 2 documents will be updated.');
  await field.fill('Aims for 2027');
  await field.press('Enter');
  await expect(page.getByText('Heading renamed, 4 links updated.')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(item).toHaveText('Aims for 2027');
  if (!isMobile) await expect(item).toBeFocused();
  expect(await source(page)).toBe(
    '# Roadmap\n\n- [Aims for 2027](#aims-for-2027)\n\n## Aims for 2027\n\nSee [[#Aims for 2027]].\n',
  );

  // From the command menu, for the section the cursor is in.
  if (!isMobile) {
    const editor = page.getByRole('textbox', { name: 'Markdown source' });
    await editor.press('ControlOrMeta+Home');
    await page.keyboard.press('ControlOrMeta+k');
    const search = page.getByRole('combobox', { name: 'Search commands and documents' });
    await search.fill('Rename heading');
    await search.press('Enter');
    await expect(field).toHaveValue('Roadmap');
    await expect(dialog.getByText('No links point to this heading.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }

  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill('Notes.md');
  await page
    .getByRole('option', { name: /Notes\.md/ })
    .first()
    .click();
  await expect(name).toHaveValue('Notes.md');
  await expect
    .poll(() => source(page))
    .toBe('Read [[Roadmap#Aims for 2027]] and [[Roadmap#Aims for 2027|why]].\n');
});
