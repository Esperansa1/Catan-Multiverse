import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import type { GameState } from '@hex/rules';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { SCENES } from './asset-scenes';
import { hostTable, joinBots, loadState, menuPage, playSetup, sandboxSeats, sharedSandbox, startGame } from './lobby';

const table = (ids: string[]) => SCENES.find(scene => scene.name === 'cities-knights-trade')!.build(ids);
const fresh = (ids: string[]) => createSandboxGame({ id: ids[0]!, name: 'Ada', color: '#d36b4c' }, 'classic', 1);
const tell = (state: GameState, text: string, to?: string[]) => { state.log.push({ id: state.nextLogId++, text, ...(to ? { to } : {}) }); };
const LONG_NAMES = ['Captain Beatrice Longnam', 'Commodore Camille Farrow'] as const; // as long as the server keeps
/** A sandbox table whose clock moves only when told to: a flag must not leave because the computer is slow. */
async function stoppedClock(browser: Browser): Promise<{ page: Page; ids: string[] }> {
  const page = await menuPage(browser, { clock: true });
  const ids = await sandboxSeats(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  return { page, ids };
}
const toggleLog = (page: Page) => page.getByRole('button', { name: 'Game log', exact: true }).click();
/** The largest part (0 to 1) of any of the things that the box lies over. */
const covered = (page: Page, box: string, things: string) => page.evaluate(([box, things]) => {
  const a = document.querySelector(box!)!.getBoundingClientRect();
  const all = [...document.querySelectorAll(things!)];
  if (!all.length) throw new Error(`Nothing matches ${things}`);
  return Math.max(...all.map(thing => { const b = thing.getBoundingClientRect();
    return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) / (b.width * b.height); }));
}, [box, things]);

test('while the log is closed, new events fly past and leave', async ({ browser }) => {
  const { page, ids } = await stoppedClock(browser), news = page.locator('.log-news li');
  await expect(page.locator('.log-entries li[data-log-id]').first()).toBeAttached();
  await expect(news).toHaveCount(0); // what happened before the table opened is not news
  const state = fresh(ids);
  await loadState(page, state, 'a known log');
  tell(state, 'Cedar took 1 ore from Ada.', [ids[0]!]); tell(state, 'Cedar rolled 8.');
  await loadState(page, state, 'two events');
  await expect(news).toHaveText(['Cedar rolled 8.', 'Cedar took  from Ada.']); // newest on top, the ore is a picture
  const colour = (flag: Locator) => flag.evaluate(element => getComputedStyle(element).getPropertyValue('--player-color'));
  expect(await colour(news.nth(1)), 'the colour of the player who acts, not of the first seat').toBe(await colour(news.nth(0)));
  // A burst drops the oldest at once, but not what only this player is told.
  for (const text of ['one.', 'two.', 'three.', 'four.']) tell(state, text);
  await loadState(page, state, 'a burst');
  await expect(news).toHaveText(['four.', 'three.', 'Cedar took  from Ada.']);
  await page.clock.fastForward(5_000);
  await expect(news).toHaveCount(0);

  // The open log shows them itself.
  await toggleLog(page);
  tell(state, 'five.');
  await loadState(page, state, 'an open log');
  await expect(page.locator('.log-entries li').first()).toHaveText('five.');
  await expect(news).toHaveCount(0);
  await toggleLog(page);
  await expect(news).toHaveCount(0);

  // Another game's log starts again at lower ids.
  const next = fresh(ids);
  await loadState(page, next, 'a new game');
  await expect(news).toHaveCount(0);
  tell(next, 'six.');
  await loadState(page, next, 'its first event');
  await expect(news).toHaveText(['six.']);
});

test('on a phone one flag flies, off the island, and long lines stay on the screen', async ({ browser }) => {
  const { page, ids } = await stoppedClock(browser), state = table(ids), news = page.locator('.log-news li');
  state.players[1]!.name = LONG_NAMES[0]; state.players[2]!.name = LONG_NAMES[1];
  await loadState(page, state, 'long names');
  for (const [width, height] of [[390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.clock.fastForward(5_000);
    tell(state, 'one.'); tell(state, `${LONG_NAMES[0]} stole a card from ${LONG_NAMES[1]}.`);
    await loadState(page, state, `a long line ${width}`);
    await expect(news).toHaveCount(1);
    await expect(news).toBeInViewport({ ratio: 1 });
    await expect.poll(() => covered(page, '.log-news li', '.hud-menu, .game-dock, .turn-prompt, .dice-display')).toBeLessThan(.05);
    await expect.poll(() => covered(page, '.log-news li', '.board > image')).toBeLessThan(.3); // the tip of the longest name may reach a tile's corner
  }
  await toggleLog(page);
  await expect(page.locator('.log-entries li').first()).toBeInViewport({ ratio: 1 });
});

test('a reload shows no old events', async ({ browser }) => {
  const page = await menuPage(browser);
  await hostTable(page);
  await joinBots(page, ['Bea', 'Cam']);
  await startGame(page);
  await playSetup(page);
  await expect(page.locator('.log-news li').first()).toBeAttached();
  await page.reload();
  await page.getByRole('button', { name: 'Reconnect to my saved seat' }).click();
  await expect(page.locator('.log-entries li[data-log-id]').first()).toBeAttached();
  await expect(page.locator('.log-news li')).toHaveCount(0);
});

test('the sign by the dice says what the table waits for', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser), prompt = page.locator('.turn-prompt'), words = prompt.getByRole('status'), mine = page.locator('.turn-prompt-mine');
  const show = (change: Partial<GameState>, name: string) => loadState(page, { ...fresh(ids), ...change }, name);
  const discard = (seat: number) => ({ id: seat + 1, kind: 'discard', player: ids[seat]!, count: 4 });
  for (const [text, change] of [
    ['Your turn: roll the dice', { phase: 'roll' }], ['Your turn', { phase: 'action' }], ['Move the robber', { phase: 'robber' }],
    ['Discard 4 cards', { phase: 'discard', turn: 1, pending: [discard(0), discard(1)] }], ['Make your choice', { turn: 1, pending: [{ ...discard(0), kind: 'gold' }] }]
  ] as [string, Partial<GameState>][]) {
    await show(change, text);
    await expect(words).toHaveText(text);
    await expect(mine).toHaveCount(1);
  }
  for (const [text, change] of [
    ['Waiting for Cedar', { phase: 'roll', turn: 1 }], ['Cedar is discarding', { phase: 'discard', pending: [discard(1)] }],
    ['2 players are discarding', { phase: 'discard', pending: [discard(1), discard(2)] }], ['Stone is deciding', { pending: [{ ...discard(2), kind: 'gold' }] }]
  ] as [string, Partial<GameState>][]) {
    await show(change, text);
    await expect(words).toHaveText(text);
    await expect(mine).toHaveCount(0);
  }
  // The time left stands beside the words, out of what is read aloud.
  await show({ phase: 'roll', timers: { turnMs: 90_000, decisionMs: 30_000 }, deadline: Date.now() + 80_000 }, 'a timer');
  await expect(prompt).toContainText(/1:\d\d/);
  await expect(words).toHaveText('Your turn: roll the dice');
  await expect(page.getByRole('timer')).toHaveCount(1);
  // On every screen it lies clear of the islets, the dice and the buttons, whatever it says.
  const timed = { timers: { turnMs: 90_000, decisionMs: 30_000 }, deadline: Date.now() + 80_000 };
  const lines = [
    ['Your turn: roll the dice', { phase: 'roll' }], ['Place your next building', { phase: 'setupSettlement', setupStep: 4, dice: undefined }],
    ['Waiting for Captain Beatr…', { phase: 'roll', turn: 1 }], ['Captain Beatr… is discarding', { phase: 'discard', pending: [discard(1)] }]
  ] as [string, Partial<GameState>][];
  for (const [width, height] of [[1440, 900], [1366, 768], [390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const [text, change] of lines) {
      const state = Object.assign(table(ids), timed, change);
      state.players[1]!.name = LONG_NAMES[0];
      await loadState(page, state, `long ${width}: ${text}`);
      await expect(words).toHaveText(text);
      await expect.poll(() => covered(page, '.turn-prompt', '.islet, .islet-bank, .hud-menu, .board-zoom button, .dice-display img'), `${text} ${width}x${height}`).toBeLessThan(.05);
    }
  }
  // The longest question, where the bank has a second sign right above the dice.
  const sea = SCENES.find(scene => scene.name === 'seafarers-fog-islands')!.build(ids);
  await loadState(page, { ...sea, phase: 'robber' }, 'robber or pirate');
  await expect(words).toHaveText('Move the robber or pirate');
  for (const [width, height] of [[1440, 900], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => covered(page, '.turn-prompt', '.islet-bank .islet-info'), `the bank's second sign ${width}x${height}`).toBeLessThan(.25);
  }
  await show({ phase: 'finished', winner: ids[0]! }, 'the end');
  await expect(prompt).toHaveCount(0);
});

test('the log first opens in free water', async ({ browser }) => {
  const page = await menuPage(browser, { viewport: { width: 1440, height: 900 } });
  const ids = await sandboxSeats(page), state = table(ids);
  for (let turn = 0; turn < 4; turn++) { tell(state, 'Bea\'s turn.'); tell(state, 'Bea rolled 8.'); tell(state, 'Cam stole a card from Ada.'); }
  await loadState(page, state, 'four players');
  await toggleLog(page);
  await expect.poll(() => covered(page, '.game-log', '.islet, .islet-bank, .hud-menu, .board > image')).toBeLessThan(.12);
  // At least five events are in view, and the rest scrolls.
  await expect(page.locator('.log-entries li').nth(4)).toBeInViewport({ ratio: .9 });
  expect(await page.locator('.log-entries').evaluate(list => list.scrollHeight > list.clientHeight)).toBe(true);
});
