import { test, expect, type Page } from '@playwright/test';
import { chooseMode } from './lobby';

const ALL = ['Ada', 'Bea', 'Cam', 'Dee', 'Eli'];
const SCENARIOS = ['landHo', 'pirateLairs', 'fishForCatan', 'spicesForCatan', 'explorersPirates'];

const CASES = [...SCENARIOS.map(scenario => ({ scenario, count: 3 })), { scenario: 'explorersPirates', count: 5 }];
for (const { scenario, count } of CASES) test(`${count} players finish setup in Explorers & Pirates: ${scenario}`, async ({ browser }) => {
  const names = ALL.slice(0, count);
  const contexts = await Promise.all(names.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await pages[0]!.goto('/');
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    await chooseMode(pages[0]!, 'explorersPirates', scenario);
    const url = pages[0]!.url();
    for (let i = 1; i < count; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    }
    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await pages[0]!.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    let roller: Page | undefined;
    for (let step = 0; step < 200 && !roller; step++) {
      for (const page of pages) {
        if (await page.locator('.dice-rollable').count()) { roller = page; break; }
        if (await page.locator('[data-legal-placement="settlement"]').count()) {
          await page.locator('[data-legal-placement="settlement"]').first().click({ timeout: 3000 }).catch(() => undefined);
          // A late snapshot can close the menu; the loop then picks the spot again.
          await page.getByRole('button', { name: 'Confirm settlement' }).click({ timeout: 3000 }).catch(() => undefined);
        } else if (await page.locator('[data-legal-placement="action"]').count()) {
          await page.locator('[data-legal-placement="action"]').first().click({ timeout: 3000 }).catch(() => undefined);
        } else if (await page.locator('[data-legal-placement="road"]').count()) {
          await page.locator('[data-legal-placement="road"]').first().click({ timeout: 3000 }).catch(() => undefined);
          // A late snapshot can close the menu; the loop then picks the spot again.
          await page.getByRole('button', { name: 'Confirm road' }).click({ timeout: 3000 }).catch(() => undefined);
        } else continue;
        break;
      }
      await pages[0]!.waitForTimeout(150);
    }
    expect(roller, 'setup did not finish').toBeTruthy();
    // Every player sees the same unexplored hexes, and none of their contents.
    for (const page of pages) {
      await expect(page.locator('.ep-layer')).toHaveCount(1);
      await expect(page.locator('.ck-panel')).toContainText('Unexplored hexes 32');
      expect(await page.locator('.ep-layer circle[fill="#3f9d4a"]').count()).toBe(16);
      expect(await page.locator('.ep-layer circle[fill="#e08a2a"]').count()).toBe(16);
    }
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
