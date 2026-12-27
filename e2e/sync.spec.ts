import { test, expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { FAKE_CODE, FakeDropbox } from '../src/lib/sync/fakeDropbox';
import { replaceMarkdown } from './helpers';
import AxeBuilder from '@axe-core/playwright';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Dropbox-API-Arg',
  'Access-Control-Expose-Headers': 'Dropbox-API-Result',
};

/**
 * Points a browser context at the fake Dropbox, including the sign-in redirect.
 * Contexts block the service worker: WebKit does not route requests from pages
 * a worker controls.
 */
async function useFakeDropbox(context: BrowserContext, dropbox: FakeDropbox) {
  await context.addInitScript(() => {
    (window as { __MARKEDIT_TEST_DROPBOX_KEY__?: string }).__MARKEDIT_TEST_DROPBOX_KEY__ =
      'test-app-key';
  });
  await context.route('https://www.dropbox.com/oauth2/authorize**', (route) => {
    const url = new URL(route.request().url());
    const back = new URL(url.searchParams.get('redirect_uri')!);
    back.searchParams.set('code', FAKE_CODE);
    back.searchParams.set('state', url.searchParams.get('state')!);
    // WebKit cannot fulfill redirects, so send the browser back from a page instead.
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back.toString())})</script>`,
    });
  });
  await context.route(/^https:\/\/(api|content)\.dropboxapi\.com\//, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const response = await dropbox.handle(request.url(), {
      method: request.method(),
      headers: request.headers(),
      body: request.postDataBuffer() ?? undefined,
    });
    return route.fulfill({
      status: response.status,
      headers: { ...Object.fromEntries(response.headers), ...CORS },
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
}

async function openStorage(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill('Storage and backup');
  await search.press('Enter');
  return page.getByRole('dialog', { name: 'Storage and backup' });
}

async function syncNow(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill('Sync with Dropbox now');
  // Unavailable while an automatic pass is running, and one may start at any moment.
  await expect(async () => {
    if (await search.isVisible()) await search.press('Enter');
    await expect(search).toBeHidden({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

async function connect(page: Page, checkAccessibility = false) {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeVisible();
  const storage = await openStorage(page);
  const back = page.waitForURL(/[?&]state=/);
  await storage.getByRole('button', { name: 'Connect Dropbox' }).click();
  // Dropbox sends the browser back; the app clears the sign-in parameters and syncs.
  await back;
  await expect(page).toHaveURL(/^[^?]*#\/doc\//);
  const again = await openStorage(page);
  await expect(again.getByText('Connected as writer@example.com')).toBeVisible();
  await expect(again.getByText(/Last synced/)).toBeVisible();
  if (checkAccessibility) {
    const { violations } = await new AxeBuilder({ page })
      .include('dialog[open]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }
  await page.keyboard.press('Escape');
}

test('documents sync through Dropbox between two browsers', async ({
  browser,
  browserName,
  isMobile,
}) => {
  test.skip(isMobile, 'Covered on desktop; the flow is the same.');
  const dropbox = new FakeDropbox();
  const laptopContext = await browser.newContext({ serviceWorkers: 'block' });
  await useFakeDropbox(laptopContext, dropbox);
  const laptop = await laptopContext.newPage();
  // The connected state, once (axe makes Firefox crash later in this test).
  await connect(laptop, browserName === 'chromium');
  expect(dropbox.paths()).toEqual(['/Getting started.md']);

  await replaceMarkdown(laptop, 'Markdown source', '# Written on the laptop');
  await expect
    .poll(() => dropbox.text('/Getting started.md'), { timeout: 15_000 })
    .toBe('# Written on the laptop');

  // Another device adds a file; Sync now brings it in.
  dropbox.put('/From the phone.md', '# Hello from the phone');
  await syncNow(laptop);
  const library = laptop.getByRole('complementary', { name: 'Document library' });
  await expect(
    library.getByRole('button', { name: 'From the phone.md', exact: true }),
  ).toBeVisible();
  await expect(library.getByRole('button', { name: 'Synced with Dropbox' })).toBeVisible();

  // A second browser starts with only the welcome document and receives the library.
  const desktopContext = await browser.newContext({ serviceWorkers: 'block' });
  await useFakeDropbox(desktopContext, dropbox);
  const desktop = await desktopContext.newPage();
  await connect(desktop);
  const desktopLibrary = desktop.getByRole('complementary', { name: 'Document library' });
  await expect(
    desktopLibrary.getByRole('button', { name: 'From the phone.md', exact: true }),
  ).toBeVisible();
  await expect(desktop.locator('.markdown-body h1')).toHaveText('Written on the laptop');
  expect(dropbox.paths()).toEqual(['/From the phone.md', '/Getting started.md']);

  // Disconnecting forgets the connection in that browser only.
  const storage = await openStorage(desktop);
  await storage.getByRole('button', { name: 'Disconnect' }).click();
  await expect(storage.getByRole('button', { name: 'Connect Dropbox' })).toBeVisible();
  await desktop.keyboard.press('Escape');
  await expect(desktopLibrary.getByText('Saved in this browser', { exact: false })).toBeVisible();
  expect(dropbox.paths()).toHaveLength(2);

  // Both sides change the same document: both versions are kept and can be compared.
  await laptop.bringToFront();
  await laptop.getByRole('button', { name: 'Getting started.md', exact: true }).click();
  await replaceMarkdown(laptop, 'Markdown source', '# Written on the laptop\n\nlaptop line');
  dropbox.put('/Getting started.md', '# Written on the laptop\n\nphone line');
  await syncNow(laptop);
  const banner = laptop.getByText('“Getting started.md” was changed here and on another device');
  await expect(banner).toBeVisible({ timeout: 15_000 });
  await laptop.getByRole('button', { name: 'Compare', exact: true }).click();
  const compare = laptop.getByRole('dialog', {
    name: 'Compare with “Getting started (conflicted copy).md”',
  });
  await expect(compare.getByText('Only in the other text: laptop line')).toBeAttached();
  await expect(laptop.getByRole('textbox', { name: 'Document name' })).toHaveValue(
    'Getting started.md',
  );
  // Keep the laptop's line, then drop the copy.
  await compare.getByRole('button', { name: 'Use this part' }).click();
  await expect(compare.getByRole('status')).toHaveText('No differences.');
  await compare
    .getByRole('button', { name: 'Move “Getting started (conflicted copy).md” to trash' })
    .click();
  await expect(library.getByRole('button', { name: /conflicted copy/ })).toHaveCount(0);
  await expect
    .poll(() => dropbox.text('/Getting started.md'), { timeout: 15_000 })
    .toBe('# Written on the laptop\n\nlaptop line');
  await expect
    .poll(() => dropbox.paths(), { timeout: 15_000 })
    .toEqual(['/From the phone.md', '/Getting started.md']);

  await laptopContext.close();
  await desktopContext.close();
});
