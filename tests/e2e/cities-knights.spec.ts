import { test, expect, type Page } from '@playwright/test';

const names = ['Ada', 'Bea', 'Cam', 'Dee'];

test('four players set up and play turns of Cities & Knights', async ({ browser }) => {
  const contexts = await Promise.all(names.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await pages[0]!.goto('/');
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await expect(pages[0]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
    await pages[0]!.getByLabel('Expansion').selectOption('citiesKnights:citiesKnights');
    const url = pages[0]!.url();
    for (let i = 1; i < 4; i++) {
      await pages[i]!.goto(url);
      await pages[i]!.getByLabel('Your name').fill(names[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
    }
    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await pages[0]!.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    const setup = async () => {
      for (let step = 0; step < 80; step++) {
        for (const page of pages) {
          if (await page.locator('.dice-rollable').count()) return page;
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
      throw new Error('setup did not finish');
    };
    let roller = await setup();
    await expect(roller.getByText('Barbarians').first()).toBeVisible();
    await expect(roller.getByRole('button', { name: /^Wall/ })).toBeDisabled();
    // Everyone rolls and passes: dice include the event die, and the turn passes on with no pending decision left open.
    for (let turn = 0; turn < 4; turn++) {
      await roller.getByRole('button', { name: /Roll dice/ }).click();
      await expect(roller.locator('.event-die')).toBeVisible();
      for (let i = 0; i < 60; i++) {
        // Resolve any decision the roll opened (a 7, progress cards, a free resource) with its first option.
        const prompt = roller.locator('.ck-prompt, .discard-controls, .phase-popover').first();
        if (await roller.getByRole('button', { name: /End turn/ }).isEnabled()) break;
        if (await roller.locator('[data-legal-placement="robber"]').count()) {
          await roller.locator('[data-legal-placement="robber"]').first().click();
          await roller.getByRole('button', { name: 'Confirm robber' }).click();
        } else if (await prompt.count()) await prompt.locator('button').first().click({ trial: false }).catch(() => undefined);
        await roller.waitForTimeout(100);
      }
      await roller.getByRole('button', { name: /End turn/ }).click();
      // The next player's snapshot arrives asynchronously: wait until some seat can roll.
      await expect.poll(async () => {
        for (const page of pages) if (await page.locator('.dice-rollable').count()) { roller = page; return true; }
        return false;
      }).toBe(true);
    }
    await roller.screenshot({ path: 'test-results/cities-knights.png', fullPage: true });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
