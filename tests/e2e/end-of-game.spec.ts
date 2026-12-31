import { test, expect, type Page } from '@playwright/test';
import { advance, hostTable, joinBots, joinTable, openStop, tap } from './lobby';

const BATCH = 1000;
const MAX_BATCHES = 60;
/** Points per player id: from the live table, or from the results table (which is read from the game record). */
const livePoints = (page: Page) => page.locator('.islet[data-player-hand]').evaluateAll(lines =>
  Object.fromEntries(lines.map(line => [line.getAttribute('data-player-hand'), line.querySelector('.islet-points')?.textContent])));
const resultPoints = (page: Page) => page.locator('.end-scores tbody tr[data-player]').evaluateAll(rows =>
  Object.fromEntries(rows.map(row => [row.getAttribute('data-player'), row.querySelector('.end-points')?.textContent])));

test('a finished game shows results, replays to its end, rematches, and replays again after the rematch; a spectator watches', async ({ browser }) => {
  const contexts = await Promise.all(['Ada', 'Bea', 'watcher'].map(() => browser.newContext()));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [host, bea, watcher] = pages as [Page, Page, Page];
  const players = [host, bea];
  const crashes: string[] = [];
  pages.forEach((page, i) => page.on('pageerror', error => crashes.push(`${i}: ${error.message}`)));
  try {
    await hostTable(host);
    // A short game: every page replays all of it.
    await openStop(host, 'Rules');
    await host.getByRole('slider', { name: 'Points to win' }).fill('5');
    await joinTable(bea, host.url(), 'Bea');
    await joinBots(host, ['Cam']);
    // A spectator opens the same invite link and watches without taking a seat.
    await watcher.goto(host.url());
    await tap(watcher.getByRole('button', { name: 'Watch without a seat' }));
    await expect(watcher.getByText(/Watching room/)).toBeVisible();

    for (const page of players) await tap(page.getByRole('button', { name: 'Ready to sail' }));
    await tap(host.getByRole('button', { name: /Start game/ }));
    for (const page of [...players, watcher]) await expect(page.locator('.board-camera svg.board')).toBeVisible();
    await expect(watcher.getByRole('status').filter({ hasText: 'Watching' })).toBeVisible();
    await expect(watcher.locator('.game-dock')).toHaveCount(0);
    // A spectator sees nobody's cards.
    expect(await watcher.locator('[data-self-resource]').count()).toBe(0);
    // They read the chat at the bank, and have no line to write.
    await tap(watcher.locator('.islet-bank').getByRole('button', { name: 'Chat' }));
    await expect(watcher.locator('.chat-box')).toHaveText('Nobody has said anything yet.');
    await expect(watcher.getByLabel('Chat message')).toHaveCount(0);
    await tap(watcher.locator('.islet-talk'));
    await expect(watcher.locator('.chat-box')).toHaveCount(0);

    // A player reloads mid-game and takes their seat back; the clocks restart, and the record must replay that too.
    await bea.reload();
    await tap(bea.getByRole('button', { name: 'Reconnect to my saved seat' }));
    await expect(bea.locator('.game-dock')).toBeVisible();
    // The spectator comes back to a game already under way.
    await watcher.goto(host.url());
    await tap(watcher.getByRole('button', { name: 'Watch without a seat' }));
    await expect(watcher.locator('.board-camera svg.board')).toBeVisible();
    await expect(watcher.locator('.game-dock')).toHaveCount(0);

    const turn = host.locator('.hud-turn strong');
    for (let batches = 0; batches < MAX_BATCHES && !(await turn.textContent())?.endsWith(' wins'); batches++) {
      await advance(host, BATCH);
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
    for (const page of pages) await expect(page.locator('.confetti')).toHaveCount(1);
    expect(await resultPoints(host)).toEqual(live);
    await expect(host.locator('.end-breakdown').first()).toContainText(/Settlements|Cities/);
    await expect(host.getByRole('img', { name: /Points per player/ })).toBeVisible();
    await expect(watcher.getByRole('button', { name: 'Rematch' })).toHaveCount(0);

    // The ways on are in sight without scrolling, and on a phone the replay keeps its way out on the screen.
    const size = host.viewportSize()!;
    await host.setViewportSize({ width: 1366, height: 768 });
    await expect(host.getByRole('button', { name: 'Rematch' })).toBeInViewport({ ratio: 1 });

    await host.setViewportSize({ width: 390, height: 844 });
    expect(await host.locator('.end-screen').evaluate(results => {
      results.querySelectorAll('.end-scores tbody th').forEach(name => name.lastChild!.textContent = 'Maximiliana-Wolfeschlegel');
      return results.scrollWidth - results.clientWidth;
    }), 'every column fits, whatever the names').toBe(0);
    await host.setViewportSize({ width: 1366, height: 768 });

    // The replay ends where the live game ended, and can go back to the deal.
    await tap(host.getByRole('button', { name: 'Watch the replay' }));
    await host.setViewportSize({ width: 390, height: 844 });
    for (const name of ['Close replay', 'Last step']) await expect(host.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    await host.setViewportSize(size);
    const replay = host.getByRole('dialog', { name: 'Replay' });
    await expect(replay.locator('.replay-status')).toHaveText(winner, { timeout: 60_000 });
    await expect(replay.locator('.replay-board'), 'the sea stays off the replay controls').toHaveCSS('overflow', 'hidden');
    await tap(replay.getByRole('button', { name: 'First step' }));
    await expect(replay.locator('.replay-status')).toHaveText(/'s turn$/);
    await expect(replay.locator('.replay-step')).toHaveText(/^Step 0 of /);
    // One step on sounds as it did: the first settlement is a recorded knock, which no button makes.
    await host.evaluate(() => {
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...when) { document.body.dataset.knocked = 'yes'; return start.apply(this, when); };
    });
    const silent = await host.locator('body[data-knocked]').count();
    for (let step = 1; step <= 4 && !await host.locator('body[data-knocked]').count(); step++) { // a restarted clock is a step too
      await tap(replay.getByRole('button', { name: 'Next step' }));
      await expect(replay.locator('.replay-step')).toHaveText(new RegExp(`^Step ${step} of `));
    }
    expect(silent).toBe(0);
    await expect(host.locator('body[data-knocked]')).toHaveCount(1);
    await tap(replay.getByRole('button', { name: 'Last step' }));
    await expect(replay.locator('.replay-status')).toHaveText(winner);
    await tap(replay.getByRole('button', { name: 'Close replay' }));
    await expect(host.locator('.end-scores')).toBeVisible();
    await expect(host.locator('.confetti'), 'it falls once').toHaveCount(0);

    // The host starts a rematch in the same room: a new game for the same seats.
    await tap(host.getByRole('dialog', { name: 'Game results' }).getByRole('button', { name: 'Rematch' }));
    for (const page of pages) {
      await expect(page.locator('.hud-turn strong')).not.toHaveText(/ wins$/);
      await expect(page.getByRole('dialog', { name: 'Game results' })).toHaveCount(0);
    }
    for (const page of players) await expect(page.locator('.game-dock')).toBeVisible();

    // The earlier game is still in the table menu, and replays to the same end.
    await tap(host.getByRole('button', { name: 'Table menu' }));
    await tap(host.getByRole('button', { name: `${winner.replace(/ wins$/, '')} won · results` }));
    const earlier = host.getByRole('dialog', { name: 'Game results' });
    await expect(earlier.getByRole('heading', { name: winner })).toBeVisible();
    await expect(host.locator('.confetti')).toHaveCount(0);
    expect(await resultPoints(host)).toEqual(live);
    await expect(earlier.getByRole('button', { name: 'Rematch' })).toHaveCount(0);
    await tap(earlier.getByRole('button', { name: 'Watch the replay' }));
    await expect(host.getByRole('dialog', { name: 'Replay' }).locator('.replay-status')).toHaveText(winner, { timeout: 60_000 });
    expect(crashes, 'client errors').toEqual([]);
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
