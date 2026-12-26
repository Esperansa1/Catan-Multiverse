import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import type { GameState } from '@hex/rules';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { PIXELS } from './asset-scenes';
import { Bot } from './bot';

/** Sail to one of the lobby's four stops. */
export async function openStop(page: Page, stop: 'Game' | 'Map' | 'Rules' | 'Crew'): Promise<void> {
  const button = page.getByRole('navigation', { name: 'Game setup' }).getByRole('button', { name: stop });
  await button.click();
  await expect(button).toHaveAttribute('aria-current', 'step');
}

/** Open a private table through the menu. Ends in the lobby, at the first stop. */
export async function hostTable(page: Page, name = 'Ada'): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Host a game/ }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: /Create a private table/ }).click();
  await expect(page.getByRole('heading', { name: 'Which game are you playing?' })).toBeVisible();
}

/** Take a seat from the invite link. Ends in the lobby, with the crew. */
export async function joinTable(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: /Join a table/ }).click();
  await expect(page.getByRole('heading', { name: 'Who is on board?' })).toBeVisible();
}

/** Seats without a browser: they are ready, and place their own starting pieces. */
export const joinBots = async (host: Page, names: string[]): Promise<Bot[]> => {
  const bots: Bot[] = [];
  for (const name of names) bots.push(await Bot.join(host.url(), name));
  return bots;
};

/** Pick a game mode tile (and a scenario map tile) in the lobby as the host, and wait for the server to confirm it. */
export async function chooseMode(page: Page, mode: string, scenario?: string): Promise<void> {
  for (const [stop, tile] of [['Game', `[data-mode="${mode}"]`], ...(scenario ? [['Map', `[data-scenario="${scenario}"]`]] : [])] as ['Game' | 'Map', string][]) {
    await openStop(page, stop);
    const chosen = page.locator(`${tile}[aria-pressed="true"]`);
    if (!await chosen.count()) await page.locator(tile).click();
    await chosen.waitFor();
  }
}

/** Everyone gets ready, the host (first page) starts, and every page shows the board. */
export async function startGame(...pages: Page[]): Promise<void> {
  for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
  await pages[0]!.getByRole('button', { name: /Start game/ }).click();
  for (const page of pages) await expect(page.locator('.board-camera svg.board')).toBeVisible();
}

/** Image sources of the flying cards currently on screen; sprites stay until their flight time ends, even with reduced motion. */
export const flights = (page: Page) => page.$$eval('.resource-flight img', images => images.map(image => image.getAttribute('src')));
/** The viewer's own cards. */
export const hand = (page: Page) => page.$$eval('[data-self-resource]', elements =>
  Object.fromEntries(elements.map(element => [(element as HTMLElement).dataset.selfResource!, Number(element.querySelector('strong')!.textContent)])));

export const lastLogId = (page: Page) => page.locator('.log-entries li[data-log-id]').first().getAttribute('data-log-id');

/** Do something and wait until the server's answer reaches the page's log. */
export async function played(page: Page, act: () => Promise<unknown>): Promise<void> {
  const before = await lastLogId(page);
  await act();
  await page.waitForFunction(before => document.querySelector('.log-entries li[data-log-id]')?.getAttribute('data-log-id') !== before, before);
}

/** Click the first spot (or the given one) for a piece, and confirm it. */
export const place = (page: Page, piece: 'settlement' | 'road' | 'robber', spot: Locator = page.locator(`[data-legal-placement="${piece}"]`).first()) =>
  played(page, async () => { await spot.click(); await page.getByRole('button', { name: `Confirm ${piece}` }).click(); });

/** Click through this page's starting placements, whatever the scenario asks for, until the whole table has placed. On a sandbox table the server places for the others. */
export async function playSetup(page: Page, sandbox = false): Promise<void> {
  const spot = page.locator('[data-legal-placement]').first();
  // Where a starting ship is the only choice, its button opens the spots.
  const ship = page.getByRole('button', { name: /^Ship/ }).and(page.locator(':enabled'));
  const done = page.locator('.log-entries').getByText('Setup complete');
  const others = page.locator('.islet.current:not(.self)');
  while (true) {
    if (sandbox && !await done.count() && await others.count()) await advance(page, 100, true);
    await spot.or(ship).or(done).first().waitFor({ state: 'attached' }); // the log may be closed; at once, where `expect` would retry after a pause
    if (await done.count()) return;
    const piece = await spot.count() ? await spot.getAttribute('data-legal-placement') : undefined;
    if (piece === 'settlement' || piece === 'road') await played(page, () => spot.dblclick({ force: true })); // places without a confirm step; no need to wait for it to hold still
    else if (piece) await played(page, () => spot.click());
    else { await ship.click(); await expect(spot).toBeVisible(); }
  }
}

export async function roll(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Roll dice/ }).click();
  await expect(page.locator('.hud-dice')).toContainText(/\d \+ \d = \d+/);
}

/** The dock's button that passes the turn; a sandbox table words it differently. */
export const endTurn = (page: Page) => page.getByRole('button', { name: /End turn|Next turn/ });

/** After the turn's roll: a 7 moves the robber (hands are still too small to discard), then the turn can end. */
export async function settleRoll(page: Page): Promise<void> {
  const end = endTurn(page).and(page.locator(':enabled'));
  const spot = page.locator('[data-legal-placement="robber"]').first(), victim = page.getByRole('button', { name: /^Rob / }).first();
  await expect(end.or(spot).first()).toBeVisible();
  if (!await spot.count()) return;
  await spot.click();
  await page.getByRole('button', { name: 'Confirm robber' }).click();
  await expect(end.or(victim).first()).toBeVisible();
  if (await victim.count()) await victim.click();
  await expect(end).toBeVisible();
}

export async function openSandbox(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('.board-camera svg.board')).toBeVisible();
}

const MAX_PLAYERS = 6;
/** Open a sandbox table; returns the player ids for a state on it, the viewer's first. */
export async function sandboxSeats(page: Page): Promise<string[]> {
  await openSandbox(page);
  const owner = (await page.locator('.islet.self').getAttribute('data-player-hand'))!;
  return Array.from({ length: MAX_PLAYERS }, (_, i) => i ? `${owner}:demo:${i - 1}` : owner);
}

let shared: { page: Page; ids: string[] } | undefined;
/**
 * This worker's sandbox table, still showing the last test's game. It is opened once, because a page load costs more CPU than most tests
 * that need a table. (A Playwright worker fixture would do the same, but restarts the workers for every file that uses it.)
 */
export async function sharedSandbox(browser: Browser, viewport = { width: 1280, height: 720 }): Promise<{ page: Page; ids: string[] }> {
  if (!shared) { const page = await browser.newPage({ deviceScaleFactor: PIXELS }); shared = { page, ids: await sandboxSeats(page) }; }
  await shared.page.setViewportSize(viewport);
  await shared.page.keyboard.press('Escape');
  return shared;
}
/** The shared table with a new game, as the menu's Sandbox button deals it. */
export async function newSandbox(browser: Browser): Promise<Page> {
  const { page, ids } = await sharedSandbox(browser);
  await loadState(page, createSandboxGame({ id: ids[0]!, name: 'Ada', color: '#d36b4c' }, 'classic', 1), 'a new table');
  return page;
}

/** Jump every CSS animation that has an end to its end. */
export const skipAnimations = (page: Page) => page.evaluate(() => document.getAnimations().forEach(animation => {
  if (animation.effect!.getComputedTiming().endTime !== Infinity) animation.finish();
}));

/** Put a prepared state on a sandbox table; the event text tells it from the one before. */
export async function loadState(page: Page, state: GameState, name: string): Promise<void> {
  state.lastEvent = `Prepared table: ${name}`;
  await page.evaluate(loaded => (window as unknown as { hexSend: (m: object) => void }).hexSend({ type: 'e2eState', state: loaded }), state);
  await expect(page.locator('.last-event'), 'the server loads the state (needs HEX_E2E_HOOKS=1)').toHaveText(state.lastEvent);
}

/** Let the server play up to `steps` random moves for the whole table, or only until this page's next turn, and wait for the result. */
export async function advance(page: Page, steps: number, untilMyTurn = false): Promise<void> {
  await played(page, () => page.evaluate(message => (window as unknown as { hexSend: (m: object) => void }).hexSend(message), { type: 'e2eAdvance', steps, untilMyTurn }));
}
