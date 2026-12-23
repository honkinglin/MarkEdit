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

const source = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    (
      document.querySelector('.cm-content') as unknown as {
        cmTile: { view: { state: { doc: { toString(): string } } } };
      }
    ).cmTile.view.state.doc.toString(),
  );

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
  await expect(menu.getByRole('option')).toHaveText([/^Table\s*\|/, /^Table of contents/]);
  await menu.getByRole('option').first().click();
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

test('a table of contents is inserted, followed in the preview, and kept current', async ({
  page,
  isMobile,
}) => {
  await ready(page);
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(
    page,
    'Markdown source',
    `# Guide\n\n\n\n## Install it\n\n${'text\n\n'.repeat(40)}## Use it\n\n### Tips & tricks\n\nend`,
  );
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  // Line 3 is empty: put the cursor there and type the command.
  await input.evaluate((element) => {
    const view = (element as unknown as { cmTile: { view: import('@codemirror/view').EditorView } })
      .cmTile.view;
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } });
    view.focus();
  });
  await input.pressSequentially('/toc');
  await page
    .getByRole('listbox')
    .getByRole('option', { name: /^Table of contents/ })
    .click();
  await expect
    .poll(() => source(page))
    .toContain(
      '- [Install it](#install-it)\n- [Use it](#use-it)\n  - [Tips & tricks](#tips--tricks)',
    );

  await showView(page, 'Preview', isMobile);
  const preview = page.locator('.markdown-body');
  const target = preview.getByRole('heading', { name: 'Tips & tricks' });
  await preview.getByRole('link', { name: 'Tips & tricks' }).click();
  await expect(target).toBeInViewport();
  // Following an in-document link keeps the document's address.
  expect(page.url()).not.toContain('#tips');

  // Renaming a heading, then updating, rewrites the list in place.
  await showView(page, 'Edit', isMobile);
  await input.evaluate((element) => {
    const view = (element as unknown as { cmTile: { view: import('@codemirror/view').EditorView } })
      .cmTile.view;
    const text = view.state.doc.toString();
    const from = text.indexOf('## Use it');
    view.dispatch({ changes: { from, to: from + '## Use it'.length, insert: '## Usage' } });
  });
  await command(page, 'Update table of contents');
  await expect.poll(() => source(page)).toContain('- [Usage](#usage)\n  - [Tips & tricks]');
  await expect(page.getByText('Table of contents updated')).toBeVisible();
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

test('spell check can be turned on and is remembered', async ({ page }) => {
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  await expect(input).toHaveAttribute('spellcheck', 'false');
  await command(page, 'Turn on spell check');
  await expect(input).toHaveAttribute('spellcheck', 'true');
  await page.reload();
  await expect(input).toHaveAttribute('spellcheck', 'true');
  await command(page, 'Turn off spell check');
  await expect(input).toHaveAttribute('spellcheck', 'false');
});

/** Pastes a PNG over 1 MB; more noise makes it larger. With `clear`, a corner is transparent. */
async function pasteLargeImage(page: Page, { noise = 6, clear = false, over = 1 } = {}) {
  await page.getByRole('textbox', { name: 'Markdown source', exact: true }).evaluate(
    async (element, { noise, clear, over }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1800;
      const context = canvas.getContext('2d')!;
      const image = context.createImageData(2400, 1800);
      for (let index = 0; index < image.data.length; index += 4) {
        const pixel = index / 4;
        image.data[index] = pixel % 251;
        image.data[index + 1] = (pixel >> 8) % 253;
        image.data[index + 2] = Math.random() * noise;
        image.data[index + 3] = 255;
      }
      context.putImageData(image, 0, 0);
      if (clear) context.clearRect(0, 0, 300, 300);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((value) => resolve(value!), 'image/png'),
      );
      if (blob.size < over * 1024 * 1024) throw new Error('The test image is too small');
      const data = new DataTransfer();
      data.items.add(new File([blob], 'photo.png', { type: 'image/png' }));
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: data });
      element.dispatchEvent(event);
    },
    { noise, clear, over },
  );
}

test('large pasted images are shrunk unless turned off', async ({ page, isMobile }) => {
  await ready(page);
  const image = page.locator('.markdown-body img');
  const width = () => image.evaluate((node: HTMLImageElement) => node.naturalWidth);

  await replaceMarkdown(page, 'Markdown source', '# Photo\n\n');
  // Over the 5 MB limit for stored images, like an unedited phone photo.
  await pasteLargeImage(page, { noise: 256, over: 5 });
  await expect(page.getByText(/^Image shrunk from .+ to .+/)).toBeVisible();
  // Opaque, so it becomes a JPEG; the short side is limited to 1600.
  await expect.poll(() => source(page)).toMatch(/!\[photo\]\(assets\/[a-f0-9]{16}\.jpg\)/);
  await showView(page, 'Preview', isMobile);
  await expect.poll(width).toBe(2133);

  // Transparent images stay PNG.
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(page, 'Markdown source', '# Clear\n\n');
  await pasteLargeImage(page, { clear: true });
  await expect.poll(() => source(page)).toMatch(/# Clear[\s\S]*assets\/[a-f0-9]{16}\.png/);

  await command(page, 'Storage and backup');
  const dialog = page.getByRole('dialog', { name: 'Storage and backup' });
  await dialog.getByRole('checkbox', { name: /Shrink large images/ }).uncheck();
  await dialog.getByRole('button', { name: 'Close storage and backup' }).click();
  await replaceMarkdown(page, 'Markdown source', '# Original\n\n');
  await pasteLargeImage(page);
  await expect.poll(() => source(page)).toMatch(/# Original[\s\S]*assets\/[a-f0-9]{16}\.png/);
  await showView(page, 'Preview', isMobile);
  await expect.poll(width).toBe(2400);
});

test('tasks can be ticked in the preview, and undone', async ({ page, isMobile }) => {
  await ready(page);
  await showView(page, 'Edit', isMobile);
  // Set directly: typed line breaks would continue the list with another marker.
  await page.evaluate(() => {
    const { view } = (
      document.querySelector('.cm-content') as unknown as {
        cmTile: {
          view: { state: { doc: { length: number } }; dispatch(change: object): void };
        };
      }
    ).cmTile;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: '- [ ] first\n- [x] second' },
    });
  });
  await showView(page, 'Preview', isMobile);
  const boxes = page.locator('.markdown-body').getByRole('checkbox');
  await expect(boxes).toHaveCount(2);
  await boxes.nth(0).click();
  await expect(boxes.nth(0)).toBeChecked();
  // The keyboard works too, and focus stays on the box.
  await boxes.nth(1).focus();
  await page.keyboard.press('Space');
  await expect(boxes.nth(1)).not.toBeChecked();
  await expect(boxes.nth(1)).toBeFocused();
  expect(await source(page)).toContain('[x] first');
  expect(await source(page)).toContain('[ ] second');

  if (isMobile) return;
  await page.getByRole('textbox', { name: 'Markdown source' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(boxes.nth(1)).toBeChecked();
});

test('code in more languages is highlighted', async ({ page, isMobile }) => {
  await ready(page);
  await showView(page, 'Edit', isMobile);
  await replaceMarkdown(page, 'Markdown source', '```go\nfunc main\n```');
  await showView(page, 'Preview', isMobile);
  // The welcome document's code may still be shown for a moment.
  const code = page.locator('.markdown-body pre').filter({ hasText: 'func main' });
  await expect(code.locator('.hljs-keyword')).toHaveText('func');
});
