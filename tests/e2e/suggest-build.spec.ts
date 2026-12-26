import { test, expect, type Page } from '@playwright/test';
import { newSandbox } from './lobby';

const edgeSpots = (page: Page) => page.locator('[data-suggest-spot="edge"]');
const cornerSpots = (page: Page) => page.locator('[data-suggest-spot="vertex"]');

test('clicking an empty edge, an empty corner or your settlement suggests a build', async ({ browser }) => {
  const page = await newSandbox(browser);
  // No build mode: the board shows no markers, only invisible click targets.
  await expect(page.locator('[data-legal-placement]')).toHaveCount(0);
  await expect(edgeSpots(page).first()).toBeAttached();

  // Empty edge: the road menu, with its cost.
  await edgeSpots(page).first().click();
  const roadMenu = page.getByRole('dialog', { name: 'Place road' });
  await expect(roadMenu.locator('.placement-cost img')).toHaveCount(2);
  await roadMenu.getByRole('button', { name: 'Confirm road' }).click();
  await expect(page.locator('.log-entries')).toContainText('built a road');

  // The next step reads the hand, so each road is paid for first.
  const brick = page.locator('[data-self-resource="brick"] strong');
  const confirmRoad = async () => {
    const before = (await brick.textContent())!;
    await page.getByRole('dialog', { name: 'Place road' }).getByRole('button', { name: 'Confirm road' }).click();
    await expect(brick).not.toHaveText(before);
  };
  // Roads lead out until a corner two edges away is free for a settlement.
  for (let i = 0; i < 10 && await cornerSpots(page).count() === 0; i++) {
    if (await brick.textContent() === '0') {
      await page.getByRole('button', { name: 'Table menu' }).first().click();
      const menu = page.getByRole('dialog', { name: 'Table menu' });
      await menu.getByRole('button', { name: 'Refill resources' }).click();
      await menu.getByRole('button', { name: 'Close table menu' }).click();
    }
    await edgeSpots(page).nth(i % 3).click();
    await confirmRoad();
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
  for (let i = 0; i < 6 && await brick.textContent() !== '0'; i++) {
    await edgeSpots(page).first().click();
    await confirmRoad();
  }
  await expect(brick).toHaveText('0');
  await edgeSpots(page).first().click();
  const unpaid = page.getByRole('dialog', { name: 'Place road' });
  await expect(unpaid.getByRole('button', { name: 'Confirm road' })).toBeDisabled();
  await expect(unpaid.locator('.placement-cost .missing')).not.toHaveCount(0);
});
