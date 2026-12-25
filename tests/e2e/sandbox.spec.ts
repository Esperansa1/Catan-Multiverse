import { test, expect } from '@playwright/test';

test('one player can open and reset a sandbox table', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('svg.board')).toBeVisible();
  await expect(page.locator('.hud-location small')).toHaveText('SANDBOX MAP');
  await expect(page.locator('.player-line')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Trade', exact: true })).toBeEnabled();
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');

  const ownerId = await page.locator('.player-line').first().getAttribute('data-player-hand');
  await page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first().click();
  await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm city' }).click();
  await expect(page.locator('svg.board image[href$="city_red.svg"]')).not.toHaveCount(0);

  await page.getByRole('button', { name: 'Table menu' }).first().click();
  const menu = page.getByRole('dialog', { name: 'Table menu' });
  await menu.getByRole('button', { name: 'Sound on' }).click();
  await expect(menu.getByRole('button', { name: 'Muted' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:sound'))).toBe('off');
  await menu.getByRole('button', { name: 'Muted' }).click();
  await menu.getByRole('button', { name: 'Refill resources' }).click();
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');
  await menu.getByRole('button', { name: 'Reset table' }).click();
  await expect(page.locator('svg.board image[href$="city_red.svg"]')).toHaveCount(0);
  const tiles = () => page.locator('svg.board .hex-terrain, svg.board image').evaluateAll(nodes => nodes.map(n => n.getAttribute('href') ?? n.getAttribute('fill')).join());
  const before = await tiles();
  await menu.getByRole('button', { name: 'Shuffle map' }).click();
  await expect.poll(tiles).not.toBe(before);
  await expect(page.locator('.hud-location strong')).toHaveText('Classic island');
  await menu.getByRole('button', { name: 'Close table menu' }).click();
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  const trade = page.getByRole('dialog', { name: 'Trade' });
  await trade.getByRole('button', { name: 'Give Brick' }).click();
  await trade.getByRole('button', { name: 'Receive Lumber' }).click();
  await trade.getByRole('button', { name: 'Offer to everyone' }).click();
  await expect(page.locator('.event-scroll p')).toContainText('traded with Cedar');
  await expect(trade).toHaveCount(0);
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await menu.getByRole('button', { name: 'Refill resources' }).click();
  await menu.getByRole('button', { name: 'Close table menu' }).click();
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  await trade.getByRole('button', { name: 'Clear' }).click();
  await trade.getByRole('button', { name: 'Receive Ore' }).click();
  for (let count = 0; count < 4 && await trade.getByRole('button', { name: 'Trade with bank' }).isDisabled(); count++) {
    await trade.getByRole('button', { name: 'Give Brick' }).click();
  }
  await trade.getByRole('button', { name: 'Trade with bank' }).click();
  await expect(page.locator('.event-scroll p')).toContainText('traded with the bank');
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  await trade.getByRole('button', { name: 'Give Grain' }).click();
  await trade.getByRole('button', { name: 'Request any resource' }).click();
  await trade.getByRole('button', { name: 'Offer to everyone' }).click();
  await expect(page.locator('.event-scroll p')).toContainText('traded with Cedar');
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await menu.getByRole('button', { name: 'Next roll' }).click();
  await expect(page.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Dice result' })).toBeDisabled();

  // Dice roll chart: a HUD popover with a dot for unseen rolls; Esc or an outside click closes it.
  const statsButton = page.getByRole('button', { name: 'Dice rolls' });
  await expect(statsButton.locator('.hud-dot')).toBeVisible();
  await statsButton.click();
  const stats = page.getByRole('dialog', { name: 'Dice rolls' });
  await expect(stats.locator('.dice-bar')).toHaveCount(11);
  await expect(statsButton.locator('.hud-dot')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(stats).toHaveCount(0);
  await statsButton.click();
  await expect(stats).toBeVisible();
  await page.locator('.board-stage').click({ position: { x: 5, y: 300 } });
  await expect(stats).toHaveCount(0);
  await expect(statsButton.locator('.hud-dot')).toHaveCount(0);
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await menu.getByRole('button', { name: 'Leave sandbox' }).click();
  await expect(page.getByRole('button', { name: /Sandbox/ })).toBeVisible();
});

test('the game log lists table events and the island lies in one open sea', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('svg.board')).toBeVisible();
  await expect(page.locator('.log-entries li').first()).toBeVisible();
  // One continuous sheet of water, not a ring of sea tiles.
  await expect(page.locator('svg.board [data-sea]')).toHaveCount(1);
  await expect(page.locator('svg.board polygon[fill="#0875ad"]')).toHaveCount(0);
});
