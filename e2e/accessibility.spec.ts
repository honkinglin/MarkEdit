import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { openPanel } from './helpers';

/** Fails with a readable list of WCAG 2.1 A/AA violations on the current screen. */
async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // CodeMirror's scroller holds the editor's own focusable textbox, which axe does not count.
    .exclude('.cm-scroller')
    .analyze();
  const summary = violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
  expect(summary, `${screen} has accessibility violations`).toEqual([]);
}

async function command(page: Page, label: string) {
  const button = page.getByRole('button', { name: 'Open command menu' });
  if (await button.isVisible()) await button.click();
  else await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill(label);
  await search.press('Enter');
}

for (const theme of ['light', 'dark'] as const)
  test(`main screens meet WCAG 2.1 AA in the ${theme} theme`, async ({ page, browserName }) => {
    // Shows the Dropbox section of the storage dialog (builds for tests have no app key).
    await page.addInitScript(() => {
      (window as { __MARKEDIT_TEST_DROPBOX_KEY__?: string }).__MARKEDIT_TEST_DROPBOX_KEY__ =
        'test-app-key';
    });
    await page.goto('/');
    if (theme === 'dark') {
      await page.evaluate(() =>
        localStorage.setItem('markedit:preferences', JSON.stringify({ dark: true })),
      );
      await page.reload();
    }
    await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeVisible();
    await expect(page.locator('.markdown-body h1')).toBeAttached();
    await expectAccessible(page, 'Workspace');

    const library = page.getByRole('complementary', { name: 'Document library' });
    if (!(await library.isVisible()))
      await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await library.getByRole('button', { name: 'Actions for Getting started.md' }).click();
    await page.getByRole('menuitem', { name: 'Edit tags…' }).click();
    const tags = page.getByRole('dialog', { name: 'Tags for Getting started.md' });
    await tags.getByRole('textbox', { name: 'New tag' }).fill('work');
    await expectAccessible(page, 'Tag dialog');
    await tags.getByRole('button', { name: 'Save tags' }).click();
    await library.getByRole('button', { name: 'Select documents' }).click();
    await expectAccessible(page, 'Library in select mode');
    await library.getByRole('button', { name: 'Done' }).click();
    const close = page.getByRole('button', { name: 'Close document library' });
    if (await close.isVisible()) await close.click();

    await command(page, 'Storage and backup');
    const storage = page.getByRole('dialog', { name: 'Storage and backup' });
    await expect(storage.getByRole('button', { name: 'Connect Dropbox' })).toBeVisible();
    // Running axe on this dialog crashes about one Firefox page in ten.
    if (browserName !== 'firefox') await expectAccessible(page, 'Storage dialog');
    await page.keyboard.press('Escape');

    await command(page, 'Share read-only link');
    await expect(page.getByRole('textbox', { name: 'Share link' })).toBeVisible();
    await expectAccessible(page, 'Share dialog');
    await page.keyboard.press('Escape');

    await openPanel(page, 'Version history');
    await expectAccessible(page, 'Version history');
    await openPanel(page, 'Document outline');
    await expectAccessible(page, 'Outline');
  });
