import { test, expect, type Page } from '@playwright/test';
import { applyAction, createGame } from '@hex/rules';
import { chooseMode, endTurn, hostTable, joinBots, joinTable, loadState, openStop, playSetup, roll, settleRoll, sharedSandbox, startGame } from './lobby';

const NAMES = ['Ada', 'Bea', 'Cam', 'Dee', 'Eli', 'Fay'], SEATS = 6;

/** The paired turn on the page of the player who has it: no roll, no trades with players. */
async function playPairedTurn(page: Page, name: string, rolled: string): Promise<void> {
  await expect(page.locator('.hud-turn strong')).toHaveText(`${name}'s turn`);
  await expect(page.locator('.hud-turn .paired-tag')).toContainText(`Paired with ${rolled}`);
  await expect(page.locator('.partner-prompt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trade', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Dice result' })).toBeDisabled();
  await endTurn(page).click();
}

test('six players set up, roll, and play a paired turn', async ({ page: host, browser }) => {
  const context = await browser.newContext(); const partner = await context.newPage();
  await hostTable(host);
  await chooseMode(host, 'base56');
  await openStop(host, 'Crew');
  await expect(host.locator('.lobby-heading small')).toHaveText('1/6');
  const [bea] = await joinBots(host, ['Bea', 'Cam']);
  await joinTable(partner, host.url(), 'Dee');
  await joinBots(host, ['Eli', 'Fay']);
  await expect(host.locator('.seat:not(.empty-seat)')).toHaveCount(SEATS);
  await startGame(host, partner);
  await expect(host.locator('.islet')).toHaveCount(SEATS);
  await Promise.all([playSetup(host), playSetup(partner)]);

  await expect(host.locator('.hud-turn strong')).toHaveText("Ada's turn");
  await roll(host);
  await settleRoll(host);
  await endTurn(host).click();
  // The player three seats on takes the paired turn.
  await playPairedTurn(partner, 'Dee', 'Ada');
  await expect(host.locator('.hud-turn strong')).toHaveText("Bea's turn");
  bea!.act({ type: 'roll' });
  await expect(host.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
  await context.close();
});

// On a sandbox table, which costs a quarter of a room. Ada sits three seats after Cam, so Cam's paired turn is hers.
test('five players set up, roll, and play a paired turn', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const seats = NAMES.slice(0, 5).map((name, i) => ({ id: ids[i]!, name, color: `hsl(${i * 70} 50% 40%)` }));
  await loadState(page, createGame(seats, 'grandIsland', 1), 'five players');
  await expect(page.locator('.islet')).toHaveCount(seats.length);
  await playSetup(page, true);
  await expect(page.locator('.hud-turn strong')).toHaveText("Ada's turn");
  await roll(page);
  await settleRoll(page);
  // Then the state three turns on (a sandbox passes the others' turns itself): Cam has rolled and ended.
  const later = createGame(seats, 'grandIsland', 1); later.phase = 'action'; later.turn = 2; later.dice = [2, 3];
  await loadState(page, applyAction(later, ids[2]!, { type: 'endTurn' }), "Cam's turn is over");
  await playPairedTurn(page, 'Ada', 'Cam');
  await expect(page.locator('.hud-turn .paired-tag')).toHaveCount(0);
});
