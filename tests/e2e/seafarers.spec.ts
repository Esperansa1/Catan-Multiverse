import { test, expect, type Page } from '@playwright/test';

const names = ['Ada', 'Bea', 'Cam'];

for (const scenario of ['headingForNewShores', 'fourIslands', 'fogIslands', 'throughTheDesert', 'forgottenTribe', 'clothForCatan', 'pirateIslands', 'wondersOfCatan', 'newWorld']) {
test(`three players set up and roll in Seafarers: ${scenario}`, async ({ browser }) => {
  const contexts = await Promise.all(names.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await pages[0]!.goto('/');
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
    await pages[0]!.getByLabel('Expansion').selectOption(`seafarers:${scenario}`);
    await expect(pages[0]!.locator('.map-picker button.active')).toBeVisible();
    const url = pages[0]!.url();
    for (let i = 1; i < 3; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
    }
    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await pages[0]!.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    // Setup differs per scenario (extra settlements, fixed starts): act on whichever seat has a placement open until someone can roll.
    let roller: Page | undefined;
    for (let step = 0; step < 60 && !roller; step++) {
      for (const page of pages) {
        if (await page.locator('.dice-rollable').count()) { roller = page; break; }
        if (await page.locator('[data-legal-placement="settlement"]').count()) {
          // A late snapshot can replace the spots or close the menu; the loop then tries again.
          await page.locator('[data-legal-placement="settlement"]').first().click({ timeout: 3000 }).catch(() => undefined);
          await page.getByRole('button', { name: 'Confirm settlement' }).click({ timeout: 3000 }).catch(() => undefined);
        } else if (await page.locator('[data-legal-placement="road"]').count()) {
          // A late snapshot can replace the spots or close the menu; the loop then tries again.
          await page.locator('[data-legal-placement="road"]').first().click({ timeout: 3000 }).catch(() => undefined);
          await page.getByRole('button', { name: 'Confirm road' }).click({ timeout: 3000 }).catch(() => undefined);
        } else if (await page.locator('[data-legal-placement="ship"]').count()) {
          await page.locator('[data-legal-placement="ship"]').first().click();
        } else if (await page.getByRole('button', { name: /^Ship/ }).isEnabled()) {
          await page.getByRole('button', { name: /^Ship/ }).click();
        } else continue;
        break;
      }
      await pages[0]!.waitForTimeout(150);
    }
    expect(roller, 'setup finished').toBeDefined();
    await expect(roller!.getByRole('button', { name: /Ship/ }).first()).toBeVisible();
    await roller!.getByRole('button', { name: /Roll dice/ }).click();
    await expect(roller!.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
    await roller!.screenshot({ path: `test-results/seafarers-${scenario}.png`, fullPage: true });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
}
