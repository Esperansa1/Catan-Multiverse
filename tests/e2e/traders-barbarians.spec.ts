import { test, expect, type Page } from '@playwright/test';
import { chooseMode } from './lobby';

const names = ['Ada', 'Bea', 'Cam'];
const SCENARIOS = ['fishermen', 'rivers', 'caravans', 'barbarianAttack', 'tradersBarbarians'];

for (const scenario of SCENARIOS) test(`three players finish setup in Traders & Barbarians: ${scenario}`, async ({ browser }) => {
  const contexts = await Promise.all(names.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await pages[0]!.goto('/');
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    await chooseMode(pages[0]!, 'tradersBarbarians', scenario);
    const url = pages[0]!.url();
    for (let i = 1; i < 3; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    }
    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await pages[0]!.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    let roller: Page | undefined;
    for (let step = 0; step < 80 && !roller; step++) {
      for (const page of pages) {
        if (await page.locator('.dice-rollable').count()) { roller = page; break; }
        if (await page.locator('[data-legal-placement="settlement"]').count()) {
          await page.locator('[data-legal-placement="settlement"]').first().click();
          await page.getByRole('button', { name: 'Confirm settlement' }).click();
        } else if (await page.locator('[data-legal-placement="road"]').count()) {
          await page.locator('[data-legal-placement="road"]').first().click();
          await page.getByRole('button', { name: 'Confirm road' }).click();
        } else continue;
        break;
      }
      await pages[0]!.waitForTimeout(150);
    }
    expect(roller, 'setup did not finish').toBeTruthy();
    for (const page of pages) await expect(page.locator('.tb-layer')).toHaveCount(1);
    await expect(roller!.locator('.ck-panel')).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
