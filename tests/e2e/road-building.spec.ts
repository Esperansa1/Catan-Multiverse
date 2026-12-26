import { test, expect, type Page } from '@playwright/test';
import { newSandbox } from './lobby';

/** The dock's road button, labelled Road or Free road. */
const roadButton = (page: Page) => page.getByTitle(/^(Road|Free road) \(R\)/);
const count = (page: Page, card: string) => page.locator(`[data-self-resource="${card}"] strong`);

/** Trade all four of one resource to the bank for one ore. */
async function tradeAway(page: Page, card: string) {
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  const trade = page.getByRole('dialog', { name: 'Trade' });
  await trade.getByRole('button', { name: 'Receive Ore' }).click();
  for (let i = 0; i < 4 && await trade.getByRole('button', { name: 'Trade with bank' }).isDisabled(); i++)
    await trade.getByRole('button', { name: `Give ${card}` }).click();
  await trade.getByRole('button', { name: 'Trade with bank' }).click();
  await expect(trade).toHaveCount(0);
}

test('Road Building places two free roads with no brick or lumber in hand', async ({ browser }) => {
  const page = await newSandbox(browser);
  await tradeAway(page, 'Brick');
  await tradeAway(page, 'Lumber');
  await expect(count(page, 'brick')).toHaveText('0');
  await expect(count(page, 'lumber')).toHaveText('0');
  await expect(roadButton(page)).toBeDisabled();
  await expect(roadButton(page)).toHaveAttribute('title', 'Road (R): You need 1 brick and 1 lumber more');

  await page.getByRole('button', { name: 'Road Building' }).click();
  await expect(page.locator('.log-entries')).toContainText('played a Road Building card');
  const freeRoad = roadButton(page);
  await expect(freeRoad).toContainText('Free road');
  await expect(freeRoad).toHaveClass(/selected/);
  await expect(page.getByRole('status', { name: 'Free roads' })).toContainText('Place your free roads (1 of 2)');

  for (const next of ['2 of 2', null]) {
    await page.locator('[data-legal-placement="road"]').first().click();
    const menu = page.getByRole('dialog', { name: 'Place road' });
    await expect(menu.locator('.placement-cost')).toHaveCount(0);
    await menu.getByRole('button', { name: 'Confirm road' }).click();
    if (next) await expect(page.getByRole('status', { name: 'Free roads' })).toContainText(`Place your free roads (${next})`);
  }

  await expect(count(page, 'brick')).toHaveText('0');
  await expect(count(page, 'lumber')).toHaveText('0');
  await expect(page.locator('[data-legal-placement="road"]')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Free roads' })).toHaveCount(0);
  // A third road is paid again, and this hand cannot pay for it.
  await expect(roadButton(page)).toBeDisabled();
  await expect(roadButton(page).locator('.cost-tip img')).toHaveCount(2);
});
