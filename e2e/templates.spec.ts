import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
const today = (page: Page) =>
  page.evaluate(() => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  });

test('the welcome document introduces the app', async ({ page }) => {
  await ready(page);
  const preview = page.locator('.markdown-body');
  for (const heading of [
    'Give your ideas room to grow.',
    'Write faster',
    'Connect your notes',
    'Start from a template',
    'Keep your work safe',
  ])
    await expect(preview.locator('h1, h2').filter({ hasText: heading })).toHaveCount(1);
  await expect(preview.locator('.markdown-alert-tip')).toContainText('⌘K');
});

test('a document can start from a template', async ({ page }, testInfo) => {
  await ready(page);
  await command(page, 'New from template');
  const dialog = page.getByRole('dialog', { name: 'New from template' });
  await expect(dialog.getByRole('radio', { name: 'Meeting notes' })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'Meeting notes' })).toBeFocused();
  await expect(dialog.getByRole('radio', { name: 'Meeting notes' })).toHaveAccessibleDescription(
    'Attendees, agenda, decisions, and action items.',
  );

  await dialog.getByRole('radio', { name: 'Weekly review' }).check();
  const preview = dialog.getByRole('region', { name: 'Preview of Weekly review' });
  const date = await today(page);
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText(`Weekly review — ${date}`);
  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.template-dialog')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }

  await dialog.getByRole('button', { name: 'Use template' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle(`Weekly review ${date}.md · MarkEdit`);
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText(
    'Done this week',
  );

  // Cancelling creates nothing.
  await command(page, 'New from template');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle(`Weekly review ${date}.md · MarkEdit`);
});

test('templates follow the interface language', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Switch interface language to Chinese' }).click();
  await page.getByRole('button', { name: '更多操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '从模板新建…' }).click();
  const dialog = page.getByRole('dialog', { name: '从模板新建' });
  await dialog.getByRole('radio', { name: '项目计划' }).check();
  await dialog.getByRole('button', { name: '使用模板' }).click();
  await expect(page).toHaveTitle('项目计划.md · MarkEdit');
});

test('own templates come from the Templates folder and fill in placeholders', async ({
  page,
}, testInfo) => {
  await ready(page);
  await page.locator('input[type="file"][accept*=".md"]').setInputFiles({
    name: 'Standup.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# {{title}}\n\nOn {{date}}, not {{other}}.\n'),
  });
  await expect(page).toHaveTitle('Standup.md · MarkEdit');
  await command(page, 'Save a copy as template');
  await expect(page.getByText('Saved as a template. You are editing the copy.')).toBeVisible();

  await command(page, 'New from template');
  const dialog = page.getByRole('dialog', { name: 'New from template' });
  // The user's own come first.
  await expect(dialog.getByRole('radio', { name: 'Standup' })).toBeChecked();
  const name = dialog.getByRole('textbox', { name: 'Document name' });
  await expect(name).toHaveValue('Standup');
  await name.fill('Monday: team');
  const preview = dialog.getByRole('region', { name: 'Preview of Standup' });
  await expect(preview.getByRole('heading', { level: 1 })).toHaveText('Monday: team');
  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('.template-dialog')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }
  // Another template suggests its own name.
  await dialog.getByRole('radio', { name: 'README' }).check();
  await expect(name).toHaveValue('README');
  await dialog.getByRole('radio', { name: 'Standup' }).check();
  await name.fill('Monday: team');
  await name.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle('Monday- team.md · MarkEdit');
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  await expect(source).toContainText('# Monday: team');
  await expect(source).toContainText(`On ${await today(page)}, not {{other}}.`);
});
