import { test, expect } from '@playwright/test';
import { openPanel, replaceMarkdown, showView } from './helpers';

test('compares the document with a saved version and takes back one change', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(page, 'Markdown source', '# Plan\n\nfirst idea\n\nsecond idea');
  await expect(page.getByRole('status', { name: 'All changes saved locally' })).toBeAttached();
  await openPanel(page, 'Version history');
  const history = page.getByRole('region', { name: 'Version history' });
  await history.getByRole('button', { name: 'Save snapshot' }).click();
  // The newest entry (first) is the snapshot just saved; automatic snapshots may precede it.
  await expect(
    history.getByRole('button', { name: 'Compare with current text' }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close details panel' }).click();

  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(
    page,
    'Markdown source',
    '# Plan\n\nfirst idea, revised\n\nsecond idea\n\nthird idea',
  );
  await openPanel(page, 'Version history');
  await history.getByRole('button', { name: 'Compare with current text' }).first().click();

  const dialog = page.getByRole('dialog', { name: 'Compare version with current text' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('status')).toHaveText('3 lines added, 1 removed');
  const changes = dialog.getByRole('list', { name: 'Differences' });
  await expect(changes.getByText('Only in the other text: first idea')).toBeAttached();
  await expect(changes.getByRole('button', { name: 'Use this part' })).toHaveCount(2);

  // Take back only the first change: the revision returns to the original line.
  await changes.getByRole('button', { name: 'Use this part' }).first().click();
  await expect(dialog.getByRole('status')).toHaveText('2 lines added, 0 removed');
  await dialog.getByRole('button', { name: 'Close comparison' }).click();
  await expect(dialog).toBeHidden();
  await showView(page, 'Preview', isMobile);
  await expect(page.locator('.markdown-body p')).toHaveText([
    'first idea',
    'second idea',
    'third idea',
  ]);
});
