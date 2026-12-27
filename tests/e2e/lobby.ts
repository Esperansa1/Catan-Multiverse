import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import type { GameState } from '@hex/rules';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { PIXELS } from './asset-scenes';
import { Bot } from './bot';

/**
 * Click a control in one visit to the page: a mouse click takes about five. Like Playwright, it waits until the element is visible, enabled
 * and not covered. base-game, table-fx, islets and trade click with the real mouse.
 */
export async function tap(locator: Locator): Promise<void> {
  await expect(async () => expect(await locator.evaluate(async (element: HTMLElement | SVGElement) => {
    let problem = '';
    for (const start = Date.now(); Date.now() - start < 1_000; await new Promise(done => setTimeout(done, 15))) {
      if (!element.isConnected) return 'left the page';
      if (!element.checkVisibility() || element.matches(':disabled')) { problem = 'hidden or disabled'; continue; }
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const { x, y, width, height } = element.getBoundingClientRect(), hit = document.elementFromPoint(x + width / 2, y + height / 2);
      if (!hit || !element.contains(hit)) { problem = `covered by ${hit?.outerHTML.slice(0, 120)}`; continue; }
      (hit.closest('button, a, input') as HTMLElement | null)?.focus({ preventScroll: true });
      hit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      return '';
    }
    return problem;
  }), `${locator} can be clicked`).toBe('')).toPass({ timeout: 10_000 });
}

/** Sail to one of the lobby's four stops. */
export async function openStop(page: Page, stop: 'Game' | 'Map' | 'Rules' | 'Crew'): Promise<void> {
  const button = page.getByRole('navigation', { name: 'Game setup' }).getByRole('button', { name: stop });
  await tap(button);
  await expect(button).toHaveAttribute('aria-current', 'step');
}

const lent = new Map<'plain' | 'clock', Page>();
/**
 * This worker's page for tests that start at the menu, with nothing left of the last test but the address: a new page costs twice
 * the CPU of loading the client again. The one with a `clock` runs on Playwright's clock, which a page cannot get rid of.
 */
export async function menuPage(browser: Browser, { viewport = { width: 1280, height: 720 }, clock = false } = {}): Promise<Page> {
  const kind = clock ? 'clock' : 'plain';
  let page = lent.get(kind);
  if (!page) {
    lent.set(kind, page = await (await browser.newContext()).newPage()); // so that a test can open a second tab beside it
    if (clock) await page.clock.install();
  } else {
    await page.evaluate(() => localStorage.clear());
    if (clock) await page.clock.resume();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(viewport);
  return page;
}

/** Open a private table through the menu. Ends in the lobby, at the first stop. */
export async function hostTable(page: Page, name = 'Ada'): Promise<void> {
  await page.goto('/');
  await tap(page.getByRole('button', { name: /Host a game/ }));
  await page.getByLabel('Your name').fill(name);
  await tap(page.getByRole('button', { name: /Create a private table/ }));
  await expect(page.getByRole('heading', { name: 'Which game are you playing?' })).toBeVisible();
}

/** Take a seat from the invite link. Ends in the lobby, with the crew. */
export async function joinTable(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('Your name').fill(name);
  await tap(page.getByRole('button', { name: /Join a table/ }));
  await expect(page.getByRole('heading', { name: 'Who is on board?' })).toBeVisible();
}

/** Seats without a browser: they are ready, and place their own starting pieces. */
export const joinBots = async (host: Page, names: string[]): Promise<Bot[]> => {
  const bots: Bot[] = [];
  for (const name of names) bots.push(await Bot.join(host.url(), name));
  return bots;
};

/** Pick a game mode tile (and scenario map tiles, one after another) in the lobby as the host, and wait for the server to confirm each. */
export async function chooseMode(page: Page, mode: string, ...scenarios: string[]): Promise<void> {
  for (const [i, tile] of [`[data-mode="${mode}"]`, ...scenarios.map(scenario => `[data-scenario="${scenario}"]`)].entries()) {
    if (i < 2) await openStop(page, i ? 'Map' : 'Game');
    const chosen = page.locator(`${tile}[aria-pressed="true"]`);
    if (!await chosen.count()) await tap(page.locator(tile));
    await chosen.waitFor();
  }
}

/** Everyone gets ready, the host (first page) starts, and every page shows the board. */
export async function startGame(...pages: Page[]): Promise<void> {
  for (const page of pages) await tap(page.getByRole('button', { name: 'Ready to sail' }));
  await tap(pages[0]!.getByRole('button', { name: /Start game/ }));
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
  played(page, async () => { await tap(spot); await tap(page.getByRole('button', { name: `Confirm ${piece}` })); });

/**
 * Places starting pieces on the first spot offered, as a double click on it does, until the page needs something else. In one visit to
 * the page: every game starts with this, and real clicks took a quarter of the whole run. base-game.spec.ts and table-fx.spec.ts double-click with the mouse.
 */
const placeStart = (page: Page, sandbox: boolean) => page.evaluate(async sandbox => {
  const lastLog = () => document.querySelector('.log-entries li[data-log-id]')?.getAttribute('data-log-id');
  /** The page's next change, or a moment later: the board can also move without one. Asking every few milliseconds took most of the setup's CPU. */
  const change = () => new Promise<void>(done => {
    const stop = () => { observer.disconnect(); clearTimeout(timer); done(); }, observer = new MutationObserver(stop), timer = setTimeout(stop, 50);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  const until = async <T>(what: string, find: () => T | null | undefined | false): Promise<T> => {
    for (const start = Date.now(); Date.now() - start < 10_000; await change()) { const found = find(); if (found) return found; }
    throw new Error(`Setup waits for ${what}`);
  };
  while (true) {
    const spot = await until('a spot', () => {
      const spot = document.querySelector('[data-legal-placement]'); if (spot) return spot;
      if (document.querySelector('.log-entries')?.textContent!.includes('Setup complete')) return 'done';
      if (sandbox && document.querySelector('.islet.current:not(.self)')) return 'others';
      return ([...document.querySelectorAll('button:enabled')].some(button => /^\s*Ship/.test(button.getAttribute('aria-label') ?? button.textContent!)) && 'ship');
    });
    if (typeof spot === 'string') return spot;
    // The mouse could reach it: nothing else covers its middle.
    await until('the first spot to be free', () => { const { x, y, width, height } = spot.getBoundingClientRect(); return !spot.isConnected || document.elementFromPoint(x + width / 2, y + height / 2) === spot; });
    if (!spot.isConnected) continue;
    const before = lastLog(), click = (type: string) => spot.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    click('click');
    // A module's piece is placed by one click; for the others the second skips the confirm step.
    if (['settlement', 'road'].includes(spot.getAttribute('data-legal-placement')!)) { click('click'); click('dblclick'); }
    await until('the server', () => lastLog() !== before);
  }
}, sandbox);
/** Click through this page's starting placements, whatever the scenario asks for, until the whole table has placed. On a sandbox table the server places for the others. */
export async function playSetup(page: Page, sandbox = false): Promise<void> {
  for (let next = await placeStart(page, sandbox); next !== 'done'; next = await placeStart(page, sandbox)) {
    if (next === 'others') { await advance(page, 100, true); continue; }
    // Where a starting ship is the only choice, its button opens the spots.
    await tap(page.getByRole('button', { name: /^Ship/ }).and(page.locator(':enabled')));
    await expect(page.locator('[data-legal-placement]').first()).toBeVisible();
  }
}

export async function roll(page: Page): Promise<void> {
  await tap(page.getByRole('button', { name: /Roll dice/ }));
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
  await tap(spot);
  await tap(page.getByRole('button', { name: 'Confirm robber' }));
  await expect(end.or(victim).first()).toBeVisible();
  if (await victim.count()) await tap(victim);
  await expect(end).toBeVisible();
}

export async function openSandbox(page: Page): Promise<void> {
  await page.goto('/');
  await tap(page.getByRole('button', { name: /Sandbox/ }));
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
  // As one string, because Playwright checks every value of an object it is given, several times.
  await page.evaluate(json => (window as unknown as { hexSend: (m: object) => void }).hexSend({ type: 'e2eState', state: JSON.parse(json) }), JSON.stringify(state));
  await expect(page.locator('.last-event'), 'the server loads the state (needs HEX_E2E_HOOKS=1)').toHaveText(state.lastEvent);
}

/** Let the server play up to `steps` random moves for the whole table, or only until this page's next turn, and wait for the result. */
export async function advance(page: Page, steps: number, untilMyTurn = false): Promise<void> {
  await played(page, () => page.evaluate(message => (window as unknown as { hexSend: (m: object) => void }).hexSend(message), { type: 'e2eAdvance', steps, untilMyTurn }));
}
