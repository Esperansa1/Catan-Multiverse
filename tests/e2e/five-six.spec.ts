import { test, expect, type Page } from '@playwright/test';
import { applyAction, createGame } from '@hex/rules';
import { chooseMode, endTurn, hostTable, joinBots, loadState, menuPage, openStop, playSetup, roll, settleRoll, sharedSandbox, startGame, tap } from './lobby';

const NAMES = ['Ada', 'Bea', 'Cam', 'Dee', 'Eli', 'Fay'], SEATS = 6;

/** Every page tells who has the paired turn, and after whom. */
async function expectPairedTurn(page: Page, name: string, rolled: string): Promise<void> {
  await expect(page.locator('.hud-turn strong')).toHaveText(`${name}'s turn`);
  await expect(page.locator('.hud-turn .paired-tag')).toContainText(`Paired with ${rolled}`);
}
/** The paired turn on the page of the player who has it: no roll, no trades with players. */
async function playPairedTurn(page: Page, name: string, rolled: string): Promise<void> {
  await expectPairedTurn(page, name, rolled);
  await expect(page.locator('.partner-prompt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trade', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Dice result' })).toBeDisabled();
  await tap(endTurn(page));
}

test('six players set up, roll, and play a paired turn', async ({ browser }) => {
  const host = await menuPage(browser);
  await hostTable(host);
  await chooseMode(host, 'base56');
  await openStop(host, 'Crew');
  await expect(host.locator('.lobby-heading small')).toHaveText('1/6');
  const [bea, , dee] = await joinBots(host, NAMES.slice(1));
  await expect(host.locator('.seat:not(.empty-seat)')).toHaveCount(SEATS);
  await startGame(host);
  await expect(host.locator('.islet')).toHaveCount(SEATS);
  await playSetup(host);

  await expect(host.locator('.hud-turn strong')).toHaveText("Ada's turn");
  await roll(host);
  await settleRoll(host);
  await tap(endTurn(host));
  // The player three seats on takes the paired turn.
  await expectPairedTurn(host, 'Dee', 'Ada');
  dee!.act({ type: 'endTurn' });
  await expect(host.locator('.hud-turn strong')).toHaveText("Bea's turn");
  bea!.act({ type: 'roll' });
  await expect(host.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
});

// On a sandbox table, which costs a quarter of a room. Ada sits three seats after Cam, so Cam's paired turn is hers.
test('five players set up, roll, and play a paired turn', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const seats = NAMES.slice(0, 5).map((name, i) => ({ id: ids[i]!, name }));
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

// The combined Traders & Barbarians map takes hexes away and needs as many others in their place, or the board cannot be drawn.
test('five players get a whole Traders & Barbarians board', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const seats = NAMES.slice(0, 5).map((name, i) => ({ id: ids[i]!, name }));
  await loadState(page, createGame(seats, 'tb-traders', 1, ['tradersBarbarians'], 'tradersBarbarians'), 'five players, traders');
  await expect(page.locator('.islet')).toHaveCount(seats.length);
  await expect(page.locator('.board [data-hex-id]')).toHaveCount(30);
  await expect(page.locator('.board .number-token')).toHaveCount(27);
});
