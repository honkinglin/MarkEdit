import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { replaceMarkdown } from './helpers';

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
async function openLibrary(page: Page) {
  const library = page.getByRole('complementary', { name: 'Document library' });
  if (!(await library.isVisible()))
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
  return library;
}
async function newDocument(page: Page, name: string, content: string) {
  await command(page, 'New document');
  await replaceMarkdown(page, 'Markdown source', content);
  const title = page.getByRole('textbox', { name: 'Document name' });
  await title.fill(name);
  await command(page, 'Save current document');
  await expect(page).toHaveTitle(`${name} · MarkEdit`);
}

test('documents are organized in folders', async ({ page, isMobile }, testInfo) => {
  await ready(page);
  await newDocument(page, 'Plan.md', '# Plan');
  let library = await openLibrary(page);

  await library.getByRole('button', { name: 'New folder' }).click();
  const create = page.getByRole('dialog', { name: 'New folder' });
  await create.getByRole('textbox', { name: 'Folder name' }).fill('Work/Q3');
  await create.getByRole('button', { name: 'Create folder' }).click();
  const work = library.getByRole('button', { name: 'Work, folder, 0 documents' });
  await expect(work).toHaveAttribute('aria-expanded', 'true');
  await expect(library.getByRole('button', { name: 'Q3, folder, 0 documents' })).toBeVisible();

  await library.getByRole('button', { name: 'Actions for Plan.md', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to folder…' }).click();
  const move = page.getByRole('dialog', { name: 'Move Plan.md' });
  // Already at the top level: nothing to do yet.
  await expect(move.getByRole('button', { name: 'Move', exact: true })).toBeDisabled();
  await move.getByRole('radio', { name: 'Q3' }).check();
  await move.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(library.getByRole('button', { name: 'Q3, folder, 1 document' })).toBeVisible();
  const q3 = library.getByRole('group', { name: 'Q3' });
  await expect(q3.getByRole('button', { name: 'Plan.md', exact: true })).toBeVisible();

  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.sidebar')
      .analyze();
    expect(
      violations.map(
        (violation) =>
          `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ') + ' ' + node.failureSummary).join(' | ')}`,
      ),
    ).toEqual([]);
  }

  // Collapsing hides the folder's contents; the choice is remembered.
  await library.getByRole('button', { name: 'Work, folder, 1 document' }).click();
  await expect(library.getByRole('button', { name: 'Plan.md', exact: true })).toBeHidden();
  await library.getByRole('button', { name: 'Work, folder, 1 document' }).click();

  await library.getByRole('button', { name: 'Actions for folder Work' }).click();
  await page.getByRole('menuitem', { name: 'Rename folder…' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename Work' });
  await rename.getByRole('textbox', { name: 'Folder name' }).fill('Projects');
  await rename.getByRole('button', { name: 'Rename' }).click();
  await expect(library.getByRole('button', { name: 'Projects, folder, 1 document' })).toBeVisible();

  // A new document from the folder menu lands in it.
  await library.getByRole('button', { name: 'Actions for folder Q3' }).click();
  await page.getByRole('menuitem', { name: 'New document here' }).click();
  library = await openLibrary(page);
  await expect(library.getByRole('button', { name: 'Q3, folder, 2 documents' })).toBeVisible();

  await page.reload();
  library = await openLibrary(page);
  await expect(
    library.getByRole('button', { name: 'Projects, folder, 2 documents' }),
  ).toBeVisible();
  // Searching lists documents flat, with their folder.
  await library.getByRole('textbox', { name: 'Search documents' }).fill('plan');
  await expect(library.locator('.document-tags')).toHaveText(['Projects/Q3']);
  await library.getByRole('textbox', { name: 'Search documents' }).fill('');

  if (!isMobile) {
    // Drag a document back to the top level.
    await library
      .getByRole('button', { name: 'Plan.md', exact: true })
      .dragTo(library.locator('.section-label'));
    await expect(library.getByRole('button', { name: 'Q3, folder, 1 document' })).toBeVisible();
  }
});

test('the document map shows links and opens documents', async ({ page }, testInfo) => {
  await ready(page);
  await newDocument(page, 'Roadmap.md', 'See [[Getting started]] and [[Ideas]].');
  await newDocument(page, 'Ideas.md', 'Back to [[Roadmap]].');
  await command(page, 'Document map');
  const map = page.getByRole('dialog', { name: 'Document map' });
  await expect(map).toContainText('3 documents, 3 links');
  const roadmap = map.getByRole('link', { name: 'Roadmap: links to 2, linked from 1' });
  await expect(roadmap).toBeVisible();
  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.graph-dialog')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }
  await map.getByRole('link', { name: /^Getting started:/ }).focus();
  await page.keyboard.press('Enter');
  await expect(map).toBeHidden();
  await expect(page).toHaveTitle('Getting started.md · MarkEdit');
});
