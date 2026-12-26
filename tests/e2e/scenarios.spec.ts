import { test, expect, type Page, type WebError } from '@playwright/test';
import { EXPANSIONS, MAPS, applyAction, createGame, seededRandom, type Expansion } from '@hex/rules';
import { advanceRandomly } from '../../apps/server/src/e2e';
import { Bot } from './bot';
import { advance, chooseMode, hostTable, joinBots, joinTable, loadState, openStop, playSetup, roll, settleRoll, sharedSandbox, startGame } from './lobby';

/**
 * Every expansion scenario: set up by clicking, check what the mode adds to the table, roll, then random moves
 * to a winner while the page renders the table after every batch. One scenario per mode goes through the menu,
 * the lobby and a real room; the others start on a sandbox table that each worker opens once, which takes a third of the CPU.
 */
/** Moves before the first look at the game; each later one plays this many more than the last (the server stops at 2,000), as long games change slowly. */
const BATCH = 500;
/** Batches before a game counts as stuck. */
const MAX_BATCHES = 40;
/** Random moves that finish each sandbox game soon. Most seeds do; after a rules change that leaves one unfinished, try another before suspecting the rules. */
const MOVES: Record<string, number> = {
  headingForNewShores: 162, fourIslands: 13, fogIslands: 70, throughTheDesert: 106, forgottenTribe: 128, clothForCatan: 153, pirateIslands: 72,
  wondersOfCatan: 24, newWorld: 32, fishermen: 257, rivers: 123, caravans: 42, barbarianAttack: 102, tradersBarbarians: 157,
  landHo: 111, pirateLairs: 50, fishForCatan: 67, spicesForCatan: 68, explorersPirates: 45
};
/** The Explorers & Pirates room ends early: random play often takes 20,000 moves to the real target. Every other game goes all the way. */
const LOW_TARGET = 5;
const TURNS = 4;
const SEED = 1;
const BOTS = ['Bea', 'Cam', 'Dee', 'Eli'];

type Check = (page: Page) => Promise<void>;
interface Mode { room: [scenario: string | undefined, players: number]; beforeRoll: Check; afterRoll?: Check }
const MODES: Record<Expansion, Mode> = {
  citiesKnights: {
    room: [undefined, 4],
    async beforeRoll(page) {
      // The barbarian ship waits on the sea, and the dock keeps to purchases: walls and knights' orders are on the board.
      await expect(page.locator('svg.board [data-voyage-step="0"]')).toBeVisible();
      await expect(page.locator('.dock-actions').getByRole('button', { name: /Wall|Promote|Activate/ })).toHaveCount(0);
    },
    async afterRoll(page) {
      await expect(page.locator('.event-die')).toBeVisible();
      await settleRoll(page);
      await page.getByRole('button', { name: /End turn/ }).click();
      await expect(page.locator('.hud-turn strong')).toHaveText("Bea's turn");
      // The turn comes round again and again, with nobody's decision left open.
      for (let turn = 1; turn < TURNS; turn++) {
        await advance(page, BATCH, true);
        await roll(page);
        await expect(page.locator('.event-die')).toBeVisible();
      }
    }
  },
  seafarers: {
    room: ['headingForNewShores', 3],
    async beforeRoll(page) { await expect(page.getByRole('button', { name: /Ship/ }).first()).toBeVisible(); },
    async afterRoll(page) {
      // With no build mode chosen, an empty edge or your own settlement suggests a build.
      await settleRoll(page);
      await page.locator('[data-suggest-spot="edge"]').first().click();
      await expect(page.getByRole('dialog', { name: /Place road|Choose an action/ })).toBeVisible();
      await page.keyboard.press('Escape');
      const ownerId = await page.locator('.islet.self').getAttribute('data-player-hand');
      await page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first().click();
      await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
  },
  tradersBarbarians: {
    room: ['tradersBarbarians', 3],
    async beforeRoll(page) {
      await expect(page.locator('.tb-layer')).toHaveCount(1);
      await expect(page.locator('.islet .islet-info')).toHaveCount(3);
    }
  },
  explorersPirates: {
    room: ['explorersPirates', 5],
    async beforeRoll(page) {
      // The unexplored hexes show, and none of their contents.
      await expect(page.locator('.ep-layer')).toHaveCount(1);
      await expect(page.locator('.islet-bank').getByRole('img', { name: 'Unexplored hexes: 32' })).toBeVisible();
      expect(await page.locator('.ep-layer circle[fill="#3f9d4a"]').count()).toBe(16);
      expect(await page.locator('.ep-layer circle[fill="#e08a2a"]').count()).toBe(16);
    }
  }
};

/** Checks before and after the roll, then random moves to a winner. */
async function playOut(page: Page, { beforeRoll, afterRoll }: Pick<Mode, 'beforeRoll' | 'afterRoll'>): Promise<void> {
  await beforeRoll(page);
  await roll(page);
  await afterRoll?.(page);
  const turn = page.locator('.hud-turn strong');
  for (let batch = 1; batch <= MAX_BATCHES && !(await turn.textContent())!.endsWith(' wins'); batch++) await advance(page, BATCH * batch);
  await expect(page.locator('.board-camera svg.board')).toBeVisible();
  await expect(turn).toHaveText(/ wins$/);
}
/** Runs `play` and fails on any error a page of this browser context threw meanwhile. */
async function withoutCrashes(page: Page, play: () => Promise<void>): Promise<void> {
  const crashes: string[] = []; const note = (crash: WebError) => crashes.push(crash.error().message);
  page.context().on('weberror', note);
  await play();
  page.context().off('weberror', note);
  expect(crashes, 'client errors').toEqual([]);
}

for (const { id, scenarios } of EXPANSIONS) {
  const mode = MODES[id]; const [roomScenario, players] = mode.room;
  test(`${id} ${roomScenario ?? ''} in a room of ${players}: setup, a roll, and a game to its results`, ({ page }) => withoutCrashes(page, async () => {
    const guest = await page.context().newPage(); // the second seat, on its own page as well
    await hostTable(page);
    await chooseMode(page, id, roomScenario);
    if (id === 'explorersPirates') { await openStop(page, 'Rules'); await page.getByRole('slider', { name: 'Points to win' }).fill(String(LOW_TARGET)); }
    await joinTable(guest, page.url(), BOTS[0]!);
    await joinBots(page, BOTS.slice(1, players - 1));
    await startGame(page, guest);
    await Promise.all([playSetup(page), playSetup(guest)]);
    await playOut(page, mode);
    const winner = (await page.locator('.hud-turn strong').textContent())!;
    for (const seat of [page, guest]) await expect(seat.getByRole('dialog', { name: 'Game results' }).getByRole('heading', { name: winner })).toBeVisible();
  }));

  for (const scenario of scenarios) {
    if (id === 'citiesKnights' || (scenario === roomScenario && players === 3)) continue;
    test(`${id} ${scenario} on a sandbox table: setup, a roll, and a game to its winner`, async ({ browser }) => {
      const { page, ids } = await sharedSandbox(browser);
      const seats = ids.slice(0, 3).map((id, i) => ({ id, name: ['Ada', ...BOTS][i]!, color: ['#c0392b', '#2f7d4f', '#e67e22'][i]! }));
      await withoutCrashes(page, async () => {
        let game = createGame(seats, MAPS.find(map => map.scenario === scenario)!.id, SEED, [id], scenario, SEED);
        await loadState(page, game, scenario);
        await playSetup(page, true);
        await mode.beforeRoll(page);
        await roll(page);
        const random = seededRandom(MOVES[scenario]!);
        for (let batch = 1; batch <= MAX_BATCHES && game.phase !== 'finished'; batch++) {
          game = advanceRandomly(game, BATCH * batch, random, (state, actor, action) => applyAction(state, actor, action, random));
          await loadState(page, game, `${scenario} ${batch}`);
        }
        await expect(page.locator('.hud-turn strong')).toHaveText(/ wins$/);
      });
    });
  }
}

test('every scenario deals its game from a real lobby', async () => {
  await Promise.all(EXPANSIONS.flatMap(({ id, scenarios }) => scenarios.map(async scenario => {
    const host = await Bot.host('Ada');
    const table = [host, ...await Promise.all(BOTS.slice(0, 2).map(name => Bot.join(`http://table/?room=${host.room.roomId}`, name)))];
    host.send({ type: 'configure', expansion: id, scenario });
    // A changed scenario clears every ready mark, so wait for it first.
    for (const bot of table) { await expect.poll(() => bot.snapshot?.scenario).toBe(scenario); bot.send({ type: 'ready', value: true }); }
    await expect.poll(() => host.snapshot.seats.every(seat => seat.ready), scenario).toBe(true);
    host.send({ type: 'start' });
    await expect.poll(() => host.snapshot.game?.scenarioId).toBe(scenario);
    expect(host.snapshot.game!.expansions).toEqual([id]);
    expect(host.snapshot.game!.players).toHaveLength(table.length);
    await Promise.all(table.map(bot => bot.room.leave()));
  })));
});
