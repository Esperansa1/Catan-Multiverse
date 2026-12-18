import { test, expect, type Page } from '@playwright/test';

const SHOTS = 'proof/colonist-ui/after';
const MAX_TURNS = 150;

test('table conventions: status box, log icons, supply, trade offer, robber victim and discard staging', async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1512, height: 786 } });
  const pages = [await context.newPage(), await context.newPage(), await context.newPage()];
  const names = ['Ada', 'Bea', 'Cam'];
  await pages[0]!.goto('/');
  await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
  await pages[0]!.getByLabel('Your name').fill(names[0]!);
  await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
  await expect(pages[0]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
  for (let i = 1; i < 3; i++) {
    await pages[i]!.goto(pages[0]!.url());
    await pages[i]!.getByLabel('Your name').fill(names[i]!);
    await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
    await expect(pages[i]!.getByRole('heading', { name: /Gather around/ })).toBeVisible();
  }
  for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
  await pages[0]!.getByRole('button', { name: /Start game/ }).click();
  for (const playerIndex of [0, 1, 2, 2, 1, 0]) {
    const page = pages[playerIndex]!;
    await expect(page.locator('.hud-turn strong')).toHaveText(`${names[playerIndex]}'s turn`);
    await expect(page.locator('.player-line.current')).toContainText(names[playerIndex]!);
    await page.locator('[data-legal-placement="settlement"]').first().click();
    await page.getByRole('button', { name: 'Confirm settlement' }).click();
    await page.locator('[data-legal-placement="road"]').first().click();
    await page.getByRole('button', { name: 'Confirm road' }).click();
  }

  // Turn shown by the parchment player row and the rollable dice; log names in colour, starting resources as card icons, the viewer's panel last.
  const ada = pages[0]!;
  await expect(ada.locator('.dice-rollable')).toBeVisible();
  await expect(pages[1]!.locator('.player-line.current')).toContainText('Ada');
  await expect(pages[1]!.locator('.dice-rollable')).toHaveCount(0);
  await expect(ada.locator('.status-box, .board-footer')).toHaveCount(0);
  await expect(ada.locator('.log-entries .log-name').first()).toBeVisible();
  await expect(ada.locator('.log-entries .log-cards img').first()).toBeVisible();
  await expect(ada.locator('.player-line.self')).toHaveCount(1);
  const panels = await ada.locator('.player-line').evaluateAll(lines => lines.map(line => line.getBoundingClientRect().top));
  const selfTop = await ada.locator('.player-line.self').evaluate(line => line.getBoundingClientRect().top);
  expect(selfTop).toBe(Math.max(...panels));
  await expect(ada.locator('.command-button .supply-badge')).toHaveText(['13', '3', '4']);
  await ada.screenshot({ path: `${SHOTS}/1-table-status-log-panels.png` });

  let offered = false, robbed = false, discarded = false;
  for (let turn = 0; turn < MAX_TURNS && !(discarded && offered); turn++) {
    const roller = await rollerPage(pages);
    await roller.getByRole('button', { name: /Roll dice/ }).click();
    await expect(roller.getByRole('button', { name: 'Dice result' })).toBeVisible();
    // A 7 opens discards on any seat, then the roller's robber move; resolve them until the turn can end.
    for (let step = 0; step < 20 && !await roller.getByRole('button', { name: /End turn/ }).isEnabled(); step++) {
    await roller.waitForTimeout(200);
    for (const page of pages) {
      if (!await page.getByRole('dialog', { name: 'Discard cards' }).isVisible()) continue;
      const prompt = page.getByRole('dialog', { name: 'Discard cards' });
      await expect(page.locator('.hand-panel.discarding')).toBeVisible();
      const confirm = prompt.getByRole('button', { name: 'Confirm discard' });
      await page.locator('.hand-panel.discarding .resource:enabled').first().click();
      await expect(prompt.locator('.discard-staged .resource')).toHaveCount(1);
      await prompt.locator('.discard-staged .resource').first().click();
      await expect(prompt.locator('.discard-staged .resource')).toHaveCount(0);
      while (await confirm.isDisabled()) await page.locator('.hand-panel.discarding .resource:enabled').first().click();
      await expect(prompt).toContainText(/\((\d+)\/\1\)/);
      if (!discarded) await page.screenshot({ path: `${SHOTS}/4-discard-staged-hand-red.png` });
      await confirm.click();
      await expect(prompt).toHaveCount(0);
      discarded = true;
    }
    if (await roller.locator('[data-legal-placement="robber"]').count()) {
      await roller.locator('[data-legal-placement="robber"]').first().click();
      await roller.getByRole('button', { name: 'Confirm robber' }).click();
      const picker = roller.getByRole('dialog', { name: 'Choose a player to rob' });
      if (await picker.isVisible()) {
        if (!robbed) await roller.screenshot({ path: `${SHOTS}/3-robber-choose-victim.png` });
        await picker.getByRole('button', { name: /^Rob / }).first().click();
        robbed = true;
      }
    }
    }
    await expect(roller.getByRole('button', { name: /End turn/ })).toBeEnabled();
    const card = roller.locator('.hand-panel .resource:enabled').first();
    if (!offered && await card.count()) {
      await roller.getByRole('button', { name: 'Road' }).hover();
      await expect(roller.locator('.cost-tip').filter({ visible: true })).toHaveCount(1);
      await roller.locator('.dock-actions').screenshot({ path: `${SHOTS}/5-action-bar-cost-tooltip.png` });
      const offerer = roller;
      await card.click();
      const trade = offerer.getByRole('dialog', { name: 'Trade' });
      await trade.getByRole('button', { name: 'Request any resource' }).click();
      await trade.getByRole('button', { name: 'Offer to everyone' }).click();
      const other = pages.find(page => page !== offerer)!;
      const offerPanel = other.getByRole('status', { name: 'Trade offer' });
      await expect(offerPanel).toBeVisible();
      const board = await other.locator('.board-stage').boundingBox();
      const panel = await offerPanel.boundingBox();
      expect(panel!.x + panel!.width).toBeLessThanOrEqual(board!.x + board!.width);
      await other.waitForTimeout(400);
      await other.screenshot({ path: `${SHOTS}/2-incoming-trade-offer.png` });
      await other.getByRole('button', { name: 'Reject' }).click();
      await offerer.getByRole('button', { name: 'Cancel trade offer' }).click();
      offered = true;
    }
    await roller.getByRole('button', { name: /End turn/ }).click();
  }
  expect(discarded && offered).toBe(true);
  await context.close();
});

async function rollerPage(pages: Page[]): Promise<Page> {
  await expect.poll(async () => {
    for (const page of pages) if (await page.locator('.dice-rollable').count()) return true;
    return false;
  }).toBe(true);
  for (const page of pages) if (await page.locator('.dice-rollable').count()) return page;
  throw new Error('no player can roll');
}
