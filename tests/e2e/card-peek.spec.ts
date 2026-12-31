import { test, expect, type Page } from '@playwright/test';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { SCENES } from './asset-scenes';
import { loadState, sharedSandbox } from './lobby';

const inHand = (page: Page, name: string) => page.locator('.development-cards').getByRole('button', { name });

test('a development card in hand pops up large, with its name and what it does', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser), large = page.locator('.card-peek');
  const state = createSandboxGame({ id: ids[0]!, name: 'Ada' }, 'classic', 1), me = state.players[0]!;
  state.phase = 'action'; me.development = ['knight', 'roadBuilding', 'yearPlenty', 'monopoly', 'victoryPoint']; me.newDevelopment = [];
  await loadState(page, state, 'one of each card');
  // A Victory Point cannot be played, but it can be read.
  for (const [name, text] of [['Knight', /Move the robber/], ['Road Building', /2 roads for free/], ['Year of Plenty', /any 2 resource cards/], ['Monopoly', /all their cards/], ['Victory Point', /1 victory point/]] as const) {
    await inHand(page, name).hover({ force: true });
    await expect(large.locator('strong')).toHaveText(name);
    await expect(large.locator('p')).toHaveText(text);
    await expect(inHand(page, name)).toHaveAttribute('aria-description', text);
    const box = (await large.boundingBox())!, view = page.viewportSize()!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height, `${name} lies inside the window`).toBe(true);
  }
  // Clicking a card that cannot be played does nothing, so it stays up to be read.
  await page.mouse.down(); await page.mouse.up();
  await expect(large.locator('strong')).toHaveText('Victory Point');
  await page.mouse.move(640, 5);
  await expect(large).toHaveCount(0);

  // The keyboard shows it too. A press puts it down, so it does not cover the question.
  await inHand(page, 'Knight').focus();
  await expect(large).toBeVisible();
  await inHand(page, 'Knight').click();
  await expect(page.getByRole('dialog', { name: 'Play Knight' })).toBeVisible();
  await expect(large).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
});

test('the cards of Traders & Barbarians say what they do there', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser), large = page.locator('.card-peek');
  const state = SCENES.find(scene => scene.name === 'traders-barbarians')!.build(ids.slice(0, 4));
  (state.moduleState.tradersBarbarians as { cards: Record<string, string[]> }).cards[ids[0]!] = ['knight', 'swiftJourney', 'victoryPoint'];
  await loadState(page, state, 'wagon cards');
  for (const [name, text] of [['Knight', /barbarian/], ['Swift Journey', /wagon/], ['Victory Point', /1 victory point/]] as const) {
    await inHand(page, name).hover({ force: true });
    await expect(large.locator('strong')).toHaveText(name);
    await expect(large.locator('p')).toHaveText(text);
  }
  await page.mouse.move(640, 5);
});
