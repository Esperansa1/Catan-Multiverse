import { test, expect, type Page } from '@playwright/test';
import { chooseMode } from './lobby';

for (const count of [5, 6]) {
  test(`${count} players set up, roll, and play a paired turn`, async ({ browser }) => {
    const contexts = await Promise.all(Array.from({ length: count }, () => browser.newContext()));
    const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
    const names = ['Ada', 'Bea', 'Cam', 'Dee', 'Eli', 'Fay'].slice(0, count);
    try {
      await pages[0]!.goto('/');
      await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
      await pages[0]!.getByLabel('Your name').fill(names[0]!);
      await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
      await expect(pages[0]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
      await chooseMode(pages[0]!, 'base56');
      await expect(pages[0]!.locator('.lobby-heading small').first()).toHaveText('1/6');
      const url = pages[0]!.url();
      for (let i = 1; i < count; i++) {
        await pages[i]!.goto(url);
        await pages[i]!.getByLabel('Your name').fill(names[i]!);
        await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
        await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
      }
      await expect(pages[0]!.locator('.seat:not(.empty-seat)')).toHaveCount(count);
      for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
      await pages[0]!.getByRole('button', { name: /Start game/ }).click();
      for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
      await expect(pages[0]!.locator('.player-line')).toHaveCount(count);
      const order = [...Array(count).keys(), ...[...Array(count).keys()].reverse()];
      for (const index of order) {
        const page = pages[index]!;
        await expect(page.locator('.hud-turn strong')).toHaveText(`${names[index]}'s turn`);
        await page.locator('[data-legal-placement="settlement"]').first().click();
        await page.getByRole('button', { name: 'Confirm settlement' }).click();
        await expect(page.locator('[data-legal-placement="road"]').first()).toBeVisible();
        await page.locator('[data-legal-placement="road"]').first().click();
        await page.getByRole('button', { name: 'Confirm road' }).click();
      }
      await pages[0]!.getByRole('button', { name: /Roll dice/ }).click();
      await expect(pages[0]!.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
      // A 7 shows the robber markers a moment after the dice; otherwise End turn becomes available.
      const robberSpots = pages[0]!.locator('[data-legal-placement="robber"]');
      await expect.poll(async () => await robberSpots.count() > 0 || await pages[0]!.getByRole('button', { name: /End turn/ }).isEnabled()).toBe(true);
      if (await robberSpots.count()) {
        await pages[0]!.locator('[data-legal-placement="robber"]').first().click();
        await pages[0]!.getByRole('button', { name: 'Confirm robber' }).click();
        const rob = pages[0]!.getByRole('button', { name: /^Rob / });
        if (await rob.count()) await rob.first().click();
      }
      await pages[0]!.screenshot({ path: `test-results/table-${count}.png`, fullPage: true });
      await pages[0]!.getByRole('button', { name: /End turn/ }).click();
      const partner = pages[3]!;
      await expect(partner.locator('.hud-turn strong')).toHaveText(`${names[3]}'s turn`);
      await expect(partner.locator('.hud-turn .paired-tag')).toContainText(`Paired with ${names[0]}`);
      await expect(partner.locator('.partner-prompt')).toBeVisible();
      await expect(partner.getByRole('button', { name: 'Trade', exact: true })).toBeDisabled();
      await expect(partner.getByRole('button', { name: 'Dice result' })).toBeDisabled();
      await partner.getByRole('button', { name: /End turn/ }).click();
      await expect(pages[1]!.locator('.hud-turn strong')).toHaveText(`${names[1]}'s turn`);
      await expect(pages[1]!.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
    } finally {
      await Promise.all(contexts.map(context => context.close()));
    }
  });
}
