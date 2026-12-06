import type { Page } from '@playwright/test';
// CodeMirror owns contenteditable DOM; use keyboard input rather than replacing its DOM with fill().
export async function replaceMarkdown(page: Page, label: string, content: string) {
  const input = page.getByRole('textbox', { name: label, exact: true });
  await input.click();
  await input.press('ControlOrMeta+a');
  // Firefox's insertText does not reliably update CodeMirror's document.
  if (page.context().browser()?.browserType().name() !== 'firefox') {
    await page.keyboard.insertText(content);
    return;
  }
  await input.press('Backspace');
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) await input.press('Enter');
    await input.pressSequentially(lines[index]);
  }
}

/** Opens a side panel from the toolbar, or from the More actions menu on narrow screens. */
export async function openPanel(page: Page, name: string, moreLabel = 'More actions') {
  const button = page.getByRole('button', { name, exact: true });
  if (await button.isVisible()) {
    if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
    return;
  }
  await page.getByRole('button', { name: moreLabel, exact: true }).click();
  const item = page.getByRole('menuitemcheckbox', { name, exact: true });
  if ((await item.getAttribute('aria-checked')) === 'true') await page.keyboard.press('Escape');
  else await item.click();
}

/** Narrow screens show one pane at a time; switch to the named view there. */
export async function showView(page: Page, name: 'Edit' | 'Preview', isMobile?: boolean) {
  if (!isMobile) return;
  await page
    .getByRole('group', { name: 'Editor view' })
    .getByRole('button', { name, exact: true })
    .click();
}
