import { test, expect } from '@playwright/test';

test('one player can open and reset a sandbox table', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('svg.board')).toBeVisible();
  await expect(page.locator('.hud-location small')).toHaveText('SANDBOX MAP');
  await expect(page.locator('.player-line')).toHaveCount(3);
  await expect(page.locator('.action-panel h3')).toHaveText('Trade and build');
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');

  const ownerId = await page.locator('.player-line').first().getAttribute('data-player-hand');
  await page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first().click();
  await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm city' }).click();
  await expect(page.locator('svg.board image[href$="city_gold.svg"]')).not.toHaveCount(0);

  await page.getByRole('button', { name: 'Table menu' }).first().click();
  const menu = page.getByRole('dialog', { name: 'Table menu' });
  await menu.getByRole('button', { name: 'Refill resources' }).click();
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');
  await menu.getByRole('button', { name: 'Reset table' }).click();
  await expect(page.locator('svg.board image[href$="city_gold.svg"]')).toHaveCount(0);
  await menu.getByLabel('Map').selectOption('greenValley');
  await expect(page.locator('.hud-location strong')).toHaveText('Green Valley');
  await menu.getByRole('button', { name: 'Close table menu' }).click();
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  const trade = page.getByRole('dialog', { name: 'Trade' });
  const playerOffer = trade.locator('section').nth(1);
  await playerOffer.locator('select').selectOption({ label: 'Cedar' });
  await playerOffer.locator('.hand-editor').first().getByRole('spinbutton', { name: 'Brick' }).fill('1');
  await playerOffer.locator('.hand-editor').last().getByRole('spinbutton', { name: 'Lumber' }).fill('1');
  await playerOffer.getByRole('button', { name: 'Send offer' }).click();
  await expect(page.locator('.event-scroll p')).toContainText('accepted a trade');
  await trade.getByRole('button', { name: 'Close trade' }).click();
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await menu.getByRole('button', { name: 'Next roll' }).click();
  await expect(page.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
  await menu.getByRole('button', { name: 'Leave sandbox' }).click();
  await expect(page.getByRole('button', { name: /Sandbox/ })).toBeVisible();
});
