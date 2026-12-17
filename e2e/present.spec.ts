import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function command(page: Page, label: string) {
  const button = page.getByRole('button', { name: 'Open command menu' });
  if (await button.isVisible()) await button.click();
  else await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search commands and documents' });
  await search.fill(label);
  await search.press('Enter');
}

test('a document can be presented as slides', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toBeAttached();
  await command(page, 'New from template');
  const templates = page.getByRole('dialog', { name: 'New from template' });
  await templates.getByRole('radio', { name: 'Slides' }).check();
  await templates.getByRole('button', { name: 'Use template' }).click();
  await expect(page.getByRole('textbox', { name: 'Document name' })).toHaveValue('Slides.md');

  await command(page, 'Present as slides');
  const deck = page.getByRole('dialog', { name: 'Presentation of Slides' });
  const slide = deck.locator('.slide');
  await expect(slide.getByRole('heading', { level: 1 })).toHaveText('Talk title');
  await expect(deck.locator('.presentation-count')).toHaveText('1 of 4');
  await expect(deck.getByRole('button', { name: 'Previous slide' })).toBeDisabled();
  if (testInfo.project.name === 'chromium') {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('dialog.presentation')
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  }

  await page.keyboard.press('ArrowRight');
  await expect(slide.getByRole('heading', { level: 2 })).toHaveText('Why this matters');
  await deck.getByRole('button', { name: 'Next slide' }).click();
  await expect(slide.getByRole('heading', { level: 2 })).toHaveText('How it works');
  await page.keyboard.press('End');
  await expect(deck.locator('.presentation-count')).toHaveText('4 of 4');
  await expect(slide.getByRole('heading', { level: 2 })).toHaveText('Thank you');
  await expect(deck.getByRole('button', { name: 'Next slide' })).toBeDisabled();
  await page.keyboard.press('Home');
  await expect(deck.locator('.presentation-count')).toHaveText('1 of 4');

  await deck.getByRole('button', { name: 'End presentation' }).click();
  await expect(deck).toBeHidden();
  // Presenting again starts from the first slide.
  await command(page, 'Present as slides');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(deck).toBeHidden();
  await command(page, 'Present as slides');
  await expect(deck.locator('.presentation-count')).toHaveText('1 of 4');
});
