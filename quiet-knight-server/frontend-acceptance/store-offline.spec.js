import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const url = process.env.QK_FRONTEND_URL || 'http://127.0.0.1:4173/';
test.skip(!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url), 'Local release candidate only');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

test.beforeEach(async ({ context }) => {
  // These tests never contact production, sign in, create accounts or rooms.
  await context.route('**/*', route => {
    const request = new URL(route.request().url());
    if (['http:', 'https:'].includes(request.protocol) &&
        !['localhost', '127.0.0.1'].includes(request.hostname)) return route.abort();
    return route.continue();
  });
  await mkdir('output/store-preview', { recursive: true });
});

async function move(page, from, to) {
  await page.locator(`[data-square="${from}"]`).click();
  await page.locator(`[data-square="${to}"]`).click();
}

test('store candidate preserves local play through offline reload and PGN round trip', async ({ page, context }) => {
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.goto(url);
  await expect(page.getByRole('button', { name: 'Play White', exact: true })).toBeVisible();
  await expect(page.getByText('Computer files saved for offline play', { exact: false })).toBeVisible({ timeout: 30000 });
  await page.screenshot({ path: 'output/store-preview/01-home-web-preview.png', fullPage: true });
  await page.getByRole('button', { name: 'Pass and play · offline', exact: true }).click();
  await move(page, 'e2', 'e4');
  await move(page, 'e7', 'e5');
  await page.getByRole('button', { name: 'files', exact: true }).click();
  await page.getByRole('button', { name: 'Export PGN to field', exact: true }).click();
  const exported = await page.getByLabel('PGN input', { exact: true }).inputValue();
  expect(exported).toMatch(/e4 e5/);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Study, puzzles & Chess960', exact: true }).click();
  await expect(page.locator('[data-square="e4"]')).toHaveAttribute('data-piece', 'wp');
  await expect(page.locator('[data-square="e5"]')).toHaveAttribute('data-piece', 'bp');
  await page.getByRole('button', { name: 'files', exact: true }).click();
  await page.getByLabel('PGN input', { exact: true }).fill(exported);
  await page.getByRole('button', { name: 'Import PGN', exact: true }).click();
  await expect(page.locator('[data-square="e5"]')).toHaveAttribute('data-piece', 'bp');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: 'output/store-preview/02-local-game-web-preview.png', fullPage: true });
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: 'output/store-preview/03-landscape-web-preview.png', fullPage: true });
  expect(failures).toEqual([]);
});

test('release information identifies Forest and the English interface accurately', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Open settings', exact: true }).click();
  await expect(page.getByText('Quiet Knight Forest · 1.6.24', { exact: true })).toBeVisible();
  await expect(page.getByText('Quiet Knight 1.1.11 · original Animal Kingdom', { exact: true })).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText(/Account and online-game data are sent/)).toBeVisible();
});
