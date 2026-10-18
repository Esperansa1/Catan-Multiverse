import { test, expect } from '@playwright/test';

test('three players join a private room and complete initial placement', async ({ browser }) => {
  const contexts = await Promise.all(Array.from({ length: 2 }, () => browser.newContext()));
  const pages = [await contexts[0]!.newPage(), await contexts[0]!.newPage(), await contexts[1]!.newPage()];
  const names = ['Ada', 'Bea', 'Cam'];
  try {
    await pages[0]!.goto('/');
    await expect(pages[0]!.getByRole('heading', { name: /HEX HARBOR/ })).toBeVisible();
    await pages[0]!.screenshot({ path: 'test-results/main-menu.png', fullPage: true });
    await pages[0]!.setViewportSize({ width: 390, height: 844 });
    await pages[0]!.screenshot({ path: 'test-results/mobile-menu.png', fullPage: true });
    await pages[0]!.setViewportSize({ width: 1280, height: 720 });
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
    await pages[0]!.screenshot({ path: 'test-results/lobby.png', fullPage: true });
    const url = pages[0]!.url();
    for (let i = 1; i < pages.length; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
      if (i === 1) {
        for (const page of pages.slice(0, 2)) await page.getByRole('button', { name: 'Ready to sail' }).click();
        await expect(pages[0]!.getByRole('status')).toContainText('Waiting for 1 more player');
        await expect(pages[0]!.getByRole('button', { name: /Start game/ })).toBeDisabled();
      }
    }
    await expect(pages[0]!.locator('.seat:not(.empty-seat)')).toHaveCount(3);
    await pages[2]!.getByRole('button', { name: 'Ready to sail' }).click();
    await pages[0]!.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    for (const playerIndex of [0, 1, 2, 2, 1, 0]) {
      const page = pages[playerIndex]!;
      await expect(page.locator('.hud-turn strong')).toHaveText(`${names[playerIndex]}'s turn`);
      await expect(page.locator('.action-panel h3')).toHaveText('Place a settlement');
      await expect(page.locator('svg.board g.clickable').first()).toBeVisible();
      await page.locator('svg.board g.clickable').first().click();
      await expect(page.locator('.action-panel h3')).toHaveText('Place a road');
      await page.locator('svg.board g.clickable').first().click();
    }
    await expect(pages[0]!.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
    await pages[0]!.screenshot({ path: 'test-results/game-table.png', fullPage: true });
    await pages[0]!.getByRole('button', { name: /Roll dice/ }).click();
    await expect(pages[0]!.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
    if (await pages[0]!.locator('.action-panel h3').textContent() === 'Move the robber') {
      await pages[0]!.locator('svg.board g.clickable').first().click();
    }
    await expect(pages[0]!.getByRole('button', { name: 'Trade' })).toBeVisible();
    await pages[0]!.getByRole('button', { name: 'Trade' }).click();
    await expect(pages[0]!.getByRole('dialog', { name: 'Trade' })).toBeVisible();
    await pages[0]!.screenshot({ path: 'test-results/trade-table.png', fullPage: true });
    await pages[0]!.setViewportSize({ width: 390, height: 844 });
    await pages[0]!.screenshot({ path: 'test-results/mobile-trade.png', fullPage: true });
    await pages[0]!.getByRole('button', { name: 'Close trade' }).click();
    await pages[0]!.screenshot({ path: 'test-results/mobile-table.png', fullPage: true });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('a saved seat reconnects explicitly from another tab', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const host = await context.newPage();
    await host.goto('/');
    await host.getByRole('button', { name: /Host a game/ }).click();
    await host.getByLabel('Your name').fill('Ada');
    await host.getByRole('button', { name: /Create a private table/ }).click();
    await expect(host.locator('.seat:not(.empty-seat)')).toHaveCount(1);

    const secondTab = await context.newPage();
    await secondTab.goto(host.url());
    await expect(secondTab.getByRole('button', { name: 'Reconnect to my saved seat' })).toBeVisible();
    await secondTab.getByRole('button', { name: 'Reconnect to my saved seat' }).click();
    await expect(secondTab.locator('.seat:not(.empty-seat)')).toHaveCount(1);
    await expect(secondTab.locator('.seat-name').first()).toContainText('Ada');
    await expect(host.getByRole('alert')).toContainText('Connection lost');
  } finally {
    await context.close();
  }
});
