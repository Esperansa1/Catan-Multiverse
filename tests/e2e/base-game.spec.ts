import { test, expect } from '@playwright/test';

test('three players join a private room and complete initial placement', async ({ browser }) => {
  const contexts = await Promise.all(Array.from({ length: 2 }, () => browser.newContext()));
  const pages = [await contexts[0]!.newPage(), await contexts[0]!.newPage(), await contexts[1]!.newPage()];
  const names = ['Ada', 'Bea', 'Cam'];
  try {
    await pages[0]!.goto('/');
    await expect(pages[0]!.getByRole('heading', { name: 'Hex Harbor' })).toBeVisible();
    await pages[0]!.screenshot({ path: 'test-results/main-menu.png', fullPage: true });
    await pages[0]!.setViewportSize({ width: 390, height: 844 });
    await pages[0]!.screenshot({ path: 'test-results/mobile-menu.png', fullPage: true });
    await pages[0]!.setViewportSize({ width: 1280, height: 720 });
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    await pages[0]!.screenshot({ path: 'test-results/lobby.png', fullPage: true });
    const url = pages[0]!.url();
    for (let i = 1; i < pages.length; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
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
      await expect(page.locator('[data-legal-placement="settlement"]').first()).toBeVisible();
      if (playerIndex === 0 && page === pages[0]) {
        const option = page.locator('[data-legal-placement="settlement"]').first();
        await option.click({ button: 'right' });
        await expect(page.locator('.placement-menu')).toHaveCount(0);
        const bounds = await option.boundingBox();
        await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
        await page.mouse.down();
        await page.mouse.move(bounds!.x + bounds!.width / 2 + 40, bounds!.y + bounds!.height / 2 + 20);
        await page.mouse.up();
        await expect(page.locator('.placement-menu')).toHaveCount(0);
      }
      await page.locator('[data-legal-placement="settlement"]').first().click();
      await expect(page.getByRole('dialog', { name: 'Place settlement' })).toBeVisible();
      await page.getByRole('button', { name: 'Confirm settlement' }).click();
      await expect(page.locator('[data-legal-placement="road"]').first()).toBeVisible();
      await page.locator('[data-legal-placement="road"]').first().click();
      await expect(page.getByRole('dialog', { name: 'Place road' })).toBeVisible();
      await page.getByRole('button', { name: 'Confirm road' }).click();
    }
    await expect(pages[0]!.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
    await expect(pages[0]!.locator('svg.board image[href$="settlement_red.svg"]')).not.toHaveCount(0);
    const handBounds = await pages[0]!.locator('.hand-panel').boundingBox();
    const actionBounds = await pages[0]!.locator('.dock-actions').boundingBox();
    expect(handBounds!.x).toBeLessThan(actionBounds!.x);
    expect(await pages[0]!.locator('.command-button').first().evaluate(button => getComputedStyle(button).borderWidth)).toBe('0px');
    const handCard = pages[0]!.locator('.resource-grid .resource img').first();
    const cardRatio = await handCard.evaluate(element => {
      const { width, height } = element.getBoundingClientRect();
      return width / height;
    });
    expect(cardRatio).toBeCloseTo(292 / 406, 1);
    const ownId = await pages[0]!.locator('.player-line').first().getAttribute('data-player-hand');
    await pages[0]!.locator(`svg.board g[data-vertex-id][data-owner-id="${ownId}"]`).first().click();
    await expect(pages[0]!.getByRole('dialog', { name: 'Place city' })).toBeVisible();
    await expect(pages[0]!.locator('.placement-cost .missing')).not.toHaveCount(0);
    await pages[0]!.keyboard.press('Escape');
    await expect(pages[0]!.getByRole('dialog', { name: 'Place city' })).toHaveCount(0);
    await pages[0]!.screenshot({ path: 'test-results/game-table.png', fullPage: true });
    await pages[0]!.getByRole('button', { name: /Roll dice/ }).click();
    await expect(pages[0]!.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
    // A 7 opens the robber a moment after the dice show; any other roll opens trading.
    await expect(pages[0]!.locator('[data-legal-placement="robber"]').or(pages[0]!.getByRole('button', { name: 'Trade', exact: true, disabled: false })).first()).toBeVisible();
    if (await pages[0]!.locator('[data-legal-placement="robber"]').count()) {
      await pages[0]!.locator('[data-legal-placement="robber"]').first().click();
      await pages[0]!.getByRole('button', { name: 'Confirm robber' }).click();
      const rob = pages[0]!.getByRole('button', { name: /^Rob / });
      if (await rob.count()) await rob.first().click();
    }
    const board = pages[0]!.locator('svg.board');
    const boardStage = pages[0]!.locator('.board-stage');
    const beforePan = await pages[0]!.locator('.board-camera').evaluate(element => getComputedStyle(element).transform);
    const stageBounds = await boardStage.boundingBox();
    await pages[0]!.mouse.move(stageBounds!.x + 60, stageBounds!.y + 100);
    await pages[0]!.mouse.down();
    await pages[0]!.mouse.move(stageBounds!.x + 100, stageBounds!.y + 115);
    await pages[0]!.mouse.up();
    await expect.poll(() => pages[0]!.locator('.board-camera').evaluate(element => getComputedStyle(element).transform)).not.toBe(beforePan);
    await board.click();
    await expect(board).toBeVisible();
    const beforeZoom = await board.boundingBox();
    await pages[0]!.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThan(beforeZoom!.width);
    await expect(pages[0]!.getByRole('button', { name: 'Trade', exact: true })).toBeVisible();
    await pages[0]!.getByRole('button', { name: 'Trade', exact: true }).click();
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
