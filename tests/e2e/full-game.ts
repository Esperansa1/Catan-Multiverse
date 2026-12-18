import { test, expect, type Browser, type Page } from '@playwright/test';
import { chooseMode } from './lobby';

const NAMES = ['Ada', 'Bea', 'Cam'];
/** Random moves the server plays per fast-forward; each batch is rendered by every page before the next. */
const BATCH = 400;
const MAX_BATCHES = 150;

/**
 * Three browsers play one scenario to a winner. The host fast-forwards with random legal moves through the
 * test-only server hook (`HEX_E2E_HOOKS`), and every page renders each batch through the real client.
 */
export function fullGame(mode: string, scenario?: string): void {
  test(`${mode}${scenario ? `: ${scenario}` : ''} plays to a winner in three browsers`, async ({ browser }) => {
    // The 17-point Explorers & Pirates game needs about 50 batches; leave room for a busy machine.
    test.setTimeout(480_000);
    await playToWinner(browser, mode, scenario);
  });
}

const lastLogId = (page: Page) => page.locator('.log-entries li[data-log-id]').last().getAttribute('data-log-id');

async function playToWinner(browser: Browser, mode: string, scenario?: string): Promise<void> {
  const contexts = await Promise.all(NAMES.map(() => browser.newContext()));
  const pages: Page[] = await Promise.all(contexts.map(context => context.newPage()));
  const crashes: string[] = [];
  pages.forEach((page, i) => page.on('pageerror', error => crashes.push(`${NAMES[i]}: ${error.message}`)));
  try {
    const host = pages[0]!;
    await host.goto('/');
    await host.getByRole('button', { name: /Host a game/ }).click();
    await host.getByLabel('Your name').fill(NAMES[0]!);
    await host.getByRole('button', { name: /Create a private table/ }).click();
    await expect(host.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    await chooseMode(host, mode, scenario);
    for (let i = 1; i < pages.length; i++) {
      await pages[i]!.goto(host.url());
      await pages[i]!.getByLabel('Your name').fill(NAMES[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    }
    for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await host.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    expect(await host.evaluate(() => typeof (window as unknown as { hexSend?: unknown }).hexSend), 'dev client with the test hook').toBe('function');

    const turn = host.locator('.hud-turn strong');
    let batches = 0;
    for (; batches < MAX_BATCHES && !(await turn.textContent())?.endsWith(' wins'); batches++) {
      const before = await lastLogId(host);
      await host.evaluate(steps => (window as unknown as { hexSend: (m: object) => void }).hexSend({ type: 'e2eAdvance', steps }), BATCH);
      // Wait for the batch to arrive: the turn line or the log changes, or the game ends.
      await expect.poll(async () => (await turn.textContent())?.endsWith(' wins') || await lastLogId(host) !== before
        || await host.locator('.game-error').count() > 0, { timeout: 20_000 }).toBe(true);
      const error = host.locator('.game-error');
      if (await error.count()) throw new Error(`Server refused the fast-forward: ${await error.textContent()}. Playwright may have reused a dev server started without HEX_E2E_HOOKS=1; stop it, or run on free ports with E2E_CLIENT_PORT and E2E_SERVER_PORT.`);
      expect(crashes, 'client errors').toEqual([]);
    }
    await expect(turn).toHaveText(/ wins$/, { timeout: 10_000 });
    const winner = await turn.textContent();
    for (const page of pages) {
      await expect(page.locator('.hud-turn strong')).toHaveText(winner!);
      await expect(page.locator('svg.board')).toBeVisible();
    }
    expect(crashes, 'client errors').toEqual([]);
    console.log(`${mode}${scenario ? `/${scenario}` : ''}: ${winner} after ${batches} batches`);
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
