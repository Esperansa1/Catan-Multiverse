import { test, expect } from '@playwright/test';

const SHOTS = 'proof/colonist-ui';

test('chat and dice stats work across three players, with screenshots', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pages = [await context.newPage(), await context.newPage(), await context.newPage()];
  const names = ['Ada', 'Bea', 'Cam'];
  await pages[0]!.goto('/');
  await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
  await pages[0]!.getByLabel('Your name').fill(names[0]!);
  await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
  await expect(pages[0]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
  const url = pages[0]!.url();
  for (let i = 1; i < 3; i++) {
    await pages[i]!.goto(url);
    await pages[i]!.getByLabel('Your name').fill(names[i]!);
    await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
    await expect(pages[i]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
  }

  // Lobby chat: Bea says hello, Ada and Cam both see it.
  await pages[1]!.getByLabel('Chat message').fill('Hello from Bea');
  await pages[1]!.getByRole('button', { name: 'Send' }).click();
  for (const page of pages) await expect(page.getByRole('list', { name: 'Chat' })).toContainText('Hello from Bea');
  await pages[0]!.screenshot({ path: `${SHOTS}/1-lobby-with-chat.png` });

  for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
  await pages[0]!.getByRole('button', { name: /Start game/ }).click();
  for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();

  for (const playerIndex of [0, 1, 2, 2, 1, 0]) {
    const page = pages[playerIndex]!;
    await expect(page.locator('.hud-turn strong')).toHaveText(`${names[playerIndex]}'s turn`);
    await page.locator('[data-legal-placement="settlement"]').first().click();
    await page.getByRole('button', { name: 'Confirm settlement' }).click();
    await page.locator('[data-legal-placement="road"]').first().click();
    await page.getByRole('button', { name: 'Confirm road' }).click();
  }

  await pages[0]!.getByRole('button', { name: /Roll dice/ }).click();
  // Every player sees the same single roll in the histogram, behind the HUD chart button.
  for (const page of pages) {
    const statsButton = page.getByRole('button', { name: 'Dice rolls' });
    await expect(statsButton.locator('.hud-dot')).toBeVisible();
    await statsButton.click();
    await expect(page.locator('.dice-bar-count', { hasText: '1' }).first()).toBeVisible();
    const counts = await page.locator('.dice-bar-count').allTextContents();
    expect(counts.map(Number).reduce((a, b) => a + b, 0)).toBe(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Dice rolls' })).toHaveCount(0);
  }

  // In-game chat from another seat shows on the first player's sidebar.
  await pages[2]!.getByLabel('Chat message').fill('Trade?');
  await pages[2]!.getByRole('button', { name: 'Send' }).click();
  await expect(pages[0]!.getByRole('list', { name: 'Chat' })).toContainText('Trade?');
  await pages[0]!.screenshot({ path: `${SHOTS}/2-game-player-view.png` });
  await pages[1]!.screenshot({ path: `${SHOTS}/3-game-other-player-view.png` });
  await pages[0]!.locator('.game-sidebar').screenshot({ path: `${SHOTS}/4-sidebar.png` });
});
