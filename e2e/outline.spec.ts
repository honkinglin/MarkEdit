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
