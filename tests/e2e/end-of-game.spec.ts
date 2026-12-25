import { test, expect, type Page } from '@playwright/test';

const NAMES = ['Ada', 'Bea', 'Cam'];
const BATCH = 400;
const MAX_BATCHES = 150;
const lastLogId = (page: Page) => page.locator('.log-entries li[data-log-id]').last().getAttribute('data-log-id');
/** Points per player id: from the live sidebar, or from the results table (which is read from the game record). */
const livePoints = (page: Page) => page.locator('.player-line[data-player-hand]').evaluateAll(lines =>
  Object.fromEntries(lines.map(line => [line.getAttribute('data-player-hand'), line.querySelector('.vp-badge')?.textContent])));
const resultPoints = (page: Page) => page.locator('.end-scores tbody tr[data-player]').evaluateAll(rows =>
  Object.fromEntries(rows.map(row => [row.getAttribute('data-player'), row.querySelector('.end-points')?.textContent])));

test('a finished game shows results, replays to its end, rematches, and replays again after the rematch; a spectator watches', async ({ browser }) => {
  test.setTimeout(480_000);
  const contexts = await Promise.all([...NAMES, 'watcher', 'late watcher'].map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [host, bea, , watcher, lateWatcher] = pages as [Page, Page, Page, Page, Page];
  const players = pages.slice(0, NAMES.length);
  const crashes: string[] = [];
  pages.forEach((page, i) => page.on('pageerror', error => crashes.push(`${i}: ${error.message}`)));
  try {
    await host.goto('/');
    await host.getByRole('button', { name: /Host a game/ }).click();
    await host.getByLabel('Your name').fill(NAMES[0]!);
    await host.getByRole('button', { name: /Create a private table/ }).click();
    await expect(host.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    for (let i = 1; i < NAMES.length; i++) {
      await pages[i]!.goto(host.url());
      await pages[i]!.getByLabel('Your name').fill(NAMES[i]!);
      await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
      await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
    }
    // A spectator opens the same invite link and watches without taking a seat.
    await watcher.goto(host.url());
    await watcher.getByRole('button', { name: 'Watch without a seat' }).click();
    await expect(watcher.getByText(/Watching room/)).toBeVisible();

    for (const page of players) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await host.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages.slice(0, 4)) await expect(page.locator('.board-camera svg.board')).toBeVisible();
    await expect(watcher.getByRole('status').filter({ hasText: 'Watching' })).toBeVisible();
    await expect(watcher.locator('.game-dock')).toHaveCount(0);
    // A spectator sees nobody's cards.
    expect(await watcher.locator('[data-self-resource]').count()).toBe(0);

    // A player reloads mid-game and takes their seat back; the clocks restart, and the record must replay that too.
    await bea.reload();
    await bea.getByRole('button', { name: 'Reconnect to my saved seat' }).click();
    await expect(bea.locator('.game-dock')).toBeVisible();
    // A second spectator joins a game already under way.
    await lateWatcher.goto(host.url());
    await lateWatcher.getByRole('button', { name: 'Watch without a seat' }).click();
    await expect(lateWatcher.locator('.board-camera svg.board')).toBeVisible();
    await expect(lateWatcher.locator('.game-dock')).toHaveCount(0);

    const turn = host.locator('.hud-turn strong');
    for (let batches = 0; batches < MAX_BATCHES && !(await turn.textContent())?.endsWith(' wins'); batches++) {
      const before = await lastLogId(host);
      await host.evaluate(steps => (window as unknown as { hexSend: (m: object) => void }).hexSend({ type: 'e2eAdvance', steps }), BATCH);
      await expect.poll(async () => (await turn.textContent())?.endsWith(' wins') || await lastLogId(host) !== before,
        { timeout: 20_000 }).toBe(true);
    }
    await expect(turn).toHaveText(/ wins$/, { timeout: 10_000 });
    const winner = (await turn.textContent())!;
    const live = await livePoints(host);

    // Every page, the spectator included, gets the results, read from the game record.
    for (const page of pages) {
      const results = page.getByRole('dialog', { name: 'Game results' });
      await expect(results.getByRole('heading', { name: winner })).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('.hud-turn strong')).toHaveText(winner);
    }
    expect(await resultPoints(host)).toEqual(live);
    await expect(host.locator('.end-breakdown').first()).toContainText(/Settlements|Cities/);
    await expect(host.getByRole('img', { name: /Points per player/ })).toBeVisible();
    await expect(watcher.getByRole('button', { name: 'Rematch' })).toHaveCount(0);

    // The replay ends where the live game ended, and can go back to the deal.
    await host.getByRole('button', { name: 'Watch the replay' }).click();
    const replay = host.getByRole('dialog', { name: 'Replay' });
    await expect(replay.locator('.replay-status')).toHaveText(winner, { timeout: 60_000 });
    await expect(replay.locator('.replay-board'), 'the sea stays off the replay controls').toHaveCSS('overflow', 'hidden');
    await replay.getByRole('button', { name: 'First step' }).click();
    await expect(replay.locator('.replay-status')).toHaveText(/'s turn$/);
    await expect(replay.locator('.replay-step')).toHaveText(/^Step 0 of /);
    await replay.getByRole('button', { name: 'Last step' }).click();
    await expect(replay.locator('.replay-status')).toHaveText(winner);
    await replay.getByRole('button', { name: 'Close replay' }).click();

    // The host starts a rematch in the same room: a new game for the same seats.
    await host.getByRole('dialog', { name: 'Game results' }).getByRole('button', { name: 'Rematch' }).click();
    for (const page of pages) {
      await expect(page.locator('.hud-turn strong')).not.toHaveText(/ wins$/);
      await expect(page.getByRole('dialog', { name: 'Game results' })).toHaveCount(0);
    }
    for (const page of players) await expect(page.locator('.game-dock')).toBeVisible();

    // The earlier game is still in the table menu, and replays to the same end.
    await host.getByRole('button', { name: 'Table menu' }).click();
    await host.getByRole('button', { name: `${winner.replace(/ wins$/, '')} won · results` }).click();
    const earlier = host.getByRole('dialog', { name: 'Game results' });
    await expect(earlier.getByRole('heading', { name: winner })).toBeVisible();
    expect(await resultPoints(host)).toEqual(live);
    await expect(earlier.getByRole('button', { name: 'Rematch' })).toHaveCount(0);
    await earlier.getByRole('button', { name: 'Watch the replay' }).click();
    await expect(host.getByRole('dialog', { name: 'Replay' }).locator('.replay-status')).toHaveText(winner, { timeout: 60_000 });
    expect(crashes, 'client errors').toEqual([]);
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
