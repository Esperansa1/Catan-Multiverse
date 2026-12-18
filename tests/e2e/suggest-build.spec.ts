import { test, expect, type Page } from '@playwright/test';

const edgeSpots = (page: Page) => page.locator('[data-suggest-spot="edge"]');
const cornerSpots = (page: Page) => page.locator('[data-suggest-spot="vertex"]');

test('clicking an empty edge, an empty corner or your settlement suggests a build', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('svg.board')).toBeVisible();
  // No build mode: the board shows no markers, only invisible click targets.
  await expect(page.locator('[data-legal-placement]')).toHaveCount(0);
  await expect(edgeSpots(page).first()).toBeAttached();

  // Empty edge: the road menu, with its cost.
  await edgeSpots(page).first().click();
  const roadMenu = page.getByRole('dialog', { name: 'Place road' });
  await expect(roadMenu.locator('.placement-cost img')).toHaveCount(2);
  await roadMenu.getByRole('button', { name: 'Confirm road' }).click();
  await expect(page.locator('.log-entries')).toContainText('built a road');

  // Roads lead out until a corner two edges away is free for a settlement.
  for (let i = 0; i < 10 && await cornerSpots(page).count() === 0; i++) {
    if (await page.locator('[data-self-resource="brick"] strong').textContent() === '0') {
      await page.getByRole('button', { name: 'Table menu' }).first().click();
      const menu = page.getByRole('dialog', { name: 'Table menu' });
      await menu.getByRole('button', { name: 'Refill resources' }).click();
      await menu.getByRole('button', { name: 'Close table menu' }).click();
    }
    await edgeSpots(page).nth(i % 3).click();
    await page.getByRole('dialog', { name: 'Place road' }).getByRole('button', { name: 'Confirm road' }).click();
  }
  await cornerSpots(page).first().click();
  await expect(page.getByRole('dialog', { name: 'Place settlement' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Own settlement: the city menu.
  const ownerId = await page.locator('.player-line').first().getAttribute('data-player-hand');
  await page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first().click();
  await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  await page.keyboard.press('Escape');

  // A spot you cannot pay for still opens, with the confirm button off.
  for (let i = 0; i < 6 && await page.locator('[data-self-resource="brick"] strong').textContent() !== '0'; i++) {
    await edgeSpots(page).first().click();
    const menu = page.getByRole('dialog', { name: 'Place road' });
    if (await menu.getByRole('button', { name: 'Confirm road' }).isDisabled()) break;
    await menu.getByRole('button', { name: 'Confirm road' }).click();
  }
  await expect(page.locator('[data-self-resource="brick"] strong')).toHaveText('0');
  await edgeSpots(page).first().click();
  const unpaid = page.getByRole('dialog', { name: 'Place road' });
  await expect(unpaid.getByRole('button', { name: 'Confirm road' })).toBeDisabled();
  await expect(unpaid.locator('.placement-cost .missing')).not.toHaveCount(0);
});

const names = ['Ada', 'Bea', 'Cam'];

test('Seafarers: an empty spot suggests a build once the turn starts', async ({ browser }) => {
  const contexts = await Promise.all(names.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await pages[0]!.goto('/');
    await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
    await pages[0]!.getByLabel('Your name').fill(names[0]!);
    await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
    await pages[0]!.getByLabel('Expansion').selectOption('seafarers:headingForNewShores');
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
    let roller: Page | undefined;
    for (let step = 0; step < 60 && !roller; step++) {
      for (const page of pages) {
        if (await page.locator('.dice-rollable').count()) { roller = page; break; }
        if (await page.locator('[data-legal-placement="settlement"]').count()) {
          await page.locator('[data-legal-placement="settlement"]').first().click({ timeout: 3000 }).catch(() => undefined);
          await page.getByRole('button', { name: 'Confirm settlement' }).click({ timeout: 3000 }).catch(() => undefined);
        } else if (await page.locator('[data-legal-placement="road"]').count()) {
          await page.locator('[data-legal-placement="road"]').first().click({ timeout: 3000 }).catch(() => undefined);
          await page.getByRole('button', { name: 'Confirm road' }).click({ timeout: 3000 }).catch(() => undefined);
        } else continue;
        break;
      }
      await pages[0]!.waitForTimeout(150);
    }
    expect(roller, 'setup finished').toBeDefined();
    const page = roller!;
    await page.getByRole('button', { name: /Roll dice/ }).click();
    // A 7 sends the robber first; then the action phase starts.
    for (let i = 0; i < 20 && await edgeSpots(page).count() === 0; i++) {
      if (await page.locator('[data-legal-placement="robber"]').count()) {
        await page.locator('[data-legal-placement="robber"]').first().click({ timeout: 3000 }).catch(() => undefined);
        await page.getByRole('button', { name: 'Confirm robber' }).click({ timeout: 3000 }).catch(() => undefined);
        await page.locator('.robber-victim-list button').first().click({ timeout: 1000 }).catch(() => undefined);
      }
      await page.waitForTimeout(250);
    }
    await edgeSpots(page).first().click();
    await expect(page.getByRole('dialog', { name: /Place road|Choose a piece/ })).toBeVisible();
    await page.keyboard.press('Escape');
    const ownerId = await page.locator('.player-line.self').getAttribute('data-player-hand');
    await page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first().click();
    await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
