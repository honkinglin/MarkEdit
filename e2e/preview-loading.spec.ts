import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { replaceMarkdown, showView } from './helpers';

// The preview's code is a separate file; a service worker would answer for it.
test.use({ serviceWorkers: 'block' });
const PREVIEW_CODE = /\/assets\/MarkdownPreview-[^/]+\.js$/;

test('writing and exporting work while the preview is still loading', async ({
  page,
  isMobile,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(PREVIEW_CODE, async (route) => {
    await held;
    await route.continue();
  });
  // WebKit's load event waits for the file held back above.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const lines = Array.from({ length: 80 }, (_, index) => `## Part ${index + 1}\n\nText`);
  await replaceMarkdown(page, 'Markdown source', lines.join('\n\n'));
  await expect(page.locator('.markdown-body')).toHaveCount(0);
  // Scrolling now must not leave scroll sync with the empty preview's measurements.
  const scroller = page.locator('.cm-scroller');
  await scroller.evaluate((node) => (node.scrollTop = 200));

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: /HTML/ }).first().click();
  release();
  const html = await readFile((await (await downloaded).path())!, 'utf8');
  expect(html).toContain('Part 80');

  if (!isMobile) {
    await expect(page.locator('.markdown-body h2')).toHaveCount(80);
    await scroller.evaluate((node) => (node.scrollTop = node.scrollHeight / 2));
    await expect
      .poll(() => page.locator('.preview-scroll').evaluate((node) => node.scrollTop))
      .toBeGreaterThan(500);
  }
});

test('a preview that cannot load leaves the editor usable and can be retried', async ({
  page,
  isMobile,
}) => {
  await page.route(PREVIEW_CODE, (route) => route.abort());
  await page.goto('/');
  await replaceMarkdown(page, 'Markdown source', '# Still writing');
  await showView(page, 'Preview', isMobile);
  const retry = page.getByRole('button', { name: 'Load the preview again' });
  await expect(retry).toBeVisible();
  await page.unroute(PREVIEW_CODE);
  await retry.click();
  await expect(page.locator('.markdown-body h1')).toHaveText('Still writing');
});
