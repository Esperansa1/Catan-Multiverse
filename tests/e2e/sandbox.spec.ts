import { test, expect, type Page } from '@playwright/test';
import { applyAction } from '@hex/rules';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { loadState, menuPage, newSandbox, openSandbox, sharedSandbox, tap } from './lobby';

test('one player can open and reset a sandbox table', async ({ browser }) => {
  const page = await menuPage(browser);
  await openSandbox(page);
  await expect(page.locator('.hud-location small')).toHaveText('SANDBOX MAP');
  await tap(page.getByRole('button', { name: 'Game log', exact: true }));
  await expect(page.locator('.log-entries li').first()).toBeVisible();
  await tap(page.getByRole('button', { name: 'Game log', exact: true }));
  // One continuous sheet of water, not a ring of sea tiles.
  await expect(page.locator('svg.board [data-sea]')).toHaveCount(1);
  await expect(page.locator('svg.board polygon[fill="#0875ad"]')).toHaveCount(0);
  await expect(page.locator('.islet')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Trade', exact: true })).toBeEnabled();
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');

  const ownerId = await page.locator('.islet').first().getAttribute('data-player-hand');
  await tap(page.locator(`svg.board g[data-vertex-id][data-owner-id="${ownerId}"]`).first());
  await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  await tap(page.getByRole('button', { name: 'Confirm city' }));
  await expect(page.locator('svg.board [data-vertex-id] image[href$="city_red.svg"]')).not.toHaveCount(0);

  await tap(page.getByRole('button', { name: 'Table menu' }).first());
  const menu = page.getByRole('dialog', { name: 'Table menu' });
  await tap(menu.getByRole('button', { name: 'Sound on' }));
  await expect(menu.getByRole('button', { name: 'Muted' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:sound'))).toBe('off');
  await tap(menu.getByRole('button', { name: 'Muted' }));
  await tap(menu.getByRole('button', { name: 'Refill resources' }));
  await expect(page.locator('.resource-grid .resource strong').first()).toHaveText('4');
  await tap(menu.getByRole('button', { name: 'Reset table' }));
  await expect(page.locator('svg.board [data-vertex-id] image[href$="city_red.svg"]')).toHaveCount(0);
  const tiles = () => page.locator('svg.board image').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')).join());
  const before = await tiles();
  await tap(menu.getByRole('button', { name: 'Shuffle map' }));
  await expect.poll(tiles).not.toBe(before);
  await expect(page.locator('.hud-location strong')).toHaveText('Classic island');
  await tap(menu.getByRole('button', { name: 'Close table menu' }));
  await tap(page.getByRole('button', { name: 'Trade', exact: true }));
  const trade = page.getByRole('dialog', { name: 'Trade' });
  await tap(trade.getByRole('button', { name: 'Give Brick' }));
  await tap(trade.getByRole('button', { name: 'Receive Lumber' }));
  await tap(trade.getByRole('button', { name: 'Offer to everyone' }));
  await expect(page.locator('.last-event')).toContainText('traded with Cedar');
  await expect(trade).toHaveCount(0);
  await tap(page.getByRole('button', { name: 'Table menu' }).first());
  await tap(menu.getByRole('button', { name: 'Refill resources' }));
  await tap(menu.getByRole('button', { name: 'Close table menu' }));
  await tap(page.getByRole('button', { name: 'Trade', exact: true }));
  await tap(trade.getByRole('button', { name: 'Clear' }));
  await tap(trade.getByRole('button', { name: 'Receive Ore' }));
  for (let count = 0; count < 4 && await trade.getByRole('button', { name: 'Trade with bank' }).isDisabled(); count++) {
    await tap(trade.getByRole('button', { name: 'Give Brick' }));
  }
  // The bank pays out one kind of card at a time.
  await tap(trade.getByRole('button', { name: 'Receive Wool' }));
  await expect(trade.getByRole('button', { name: 'Trade with bank' })).toBeDisabled();
  await tap(trade.getByRole('button', { name: 'Remove Wool from request' }));
  await tap(trade.getByRole('button', { name: 'Trade with bank' }));
  await expect(page.locator('.last-event')).toContainText('traded with the bank');
  await tap(page.getByRole('button', { name: 'Trade', exact: true }));
  await tap(trade.getByRole('button', { name: 'Give Grain' }));
  await tap(trade.getByRole('button', { name: 'Request any resource' }));
  await tap(trade.getByRole('button', { name: 'Offer to everyone' }));
  await expect(page.locator('.last-event')).toContainText('traded with Cedar');
  await tap(page.getByRole('button', { name: 'Table menu' }).first());
  await tap(menu.getByRole('button', { name: 'Next roll' }));
  await expect(page.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Dice result' })).toBeDisabled();

  // Dice roll chart: a HUD popover with a dot for unseen rolls; Esc or an outside click closes it.
  const statsButton = page.getByRole('button', { name: 'Dice rolls' });
  await expect(statsButton.locator('.hud-dot')).toBeVisible();
  await tap(statsButton);
  const stats = page.getByRole('dialog', { name: 'Dice rolls' });
  await expect(stats.locator('.dice-bar')).toHaveCount(11);
  await expect(statsButton.locator('.hud-dot')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(stats).toHaveCount(0);
  await tap(statsButton);
  await expect(stats).toBeVisible();
  await page.locator('.board-stage').click({ position: { x: 5, y: 300 } });
  await expect(stats).toHaveCount(0);
  await expect(statsButton.locator('.hud-dot')).toHaveCount(0);
  await tap(page.getByRole('button', { name: 'Table menu' }).first());
  await tap(menu.getByRole('button', { name: 'Leave sandbox' }));
  await expect(page.getByRole('button', { name: /Sandbox/ })).toBeVisible();
});

test('a 7: cards to discard are staged and put back, then the robber chooses between two players', async ({ browser }) => {
  const { page, ids: [owner] } = await sharedSandbox(browser) as { page: Page; ids: [string] };
  const start = createSandboxGame({ id: owner, name: 'Ada', color: '#d36b4c' }, 'classic', 1);
  const hex = Object.values(start.board.hexes).find(h => h.id !== start.board.robber && !start.players[0]!.settlements.some(v => h.vertices.includes(v)))!;
  start.players[1]!.settlements = [hex.vertices[0]!]; start.players[2]!.settlements = [hex.vertices[2]!];
  // The viewer holds four of every card; the others hold too few to discard.
  for (const demo of start.players.slice(1)) demo.hand = { ...demo.hand, brick: 0, lumber: 0, wool: 0 };
  await loadState(page, applyAction({ ...start, phase: 'roll' }, owner, { type: 'roll', dice: [3, 4] }), 'a 7');

  const prompt = page.getByRole('dialog', { name: 'Discard cards' });
  await expect(page.locator('.hand-panel.discarding')).toBeVisible();
  const card = page.locator('.hand-panel.discarding .resource:enabled').first();
  const staged = prompt.locator('.discard-staged .resource');
  await tap(card);
  await expect(staged).toHaveCount(1);
  await tap(staged.first());
  await expect(staged).toHaveCount(0);
  const confirm = prompt.getByRole('button', { name: 'Confirm discard' });
  while (await confirm.isDisabled()) await tap(card);
  await expect(prompt).toContainText(/\((\d+)\/\1\)/);
  await tap(confirm);
  await expect(prompt).toHaveCount(0);

  await tap(page.locator(`[data-hex-id="${hex.id}"] [data-legal-placement="robber"]`));
  await tap(page.getByRole('button', { name: 'Confirm robber' }));
  await expect(page.locator('.islets').getByRole('button', { name: /^Rob / })).toHaveCount(2);
  await tap(page.getByRole('button', { name: /^Rob / }).first());
  await expect(page.locator('.log-entries')).toContainText('stole a card from');
});

test('the game log opens from its button and moves where it is dragged', async ({ browser }) => {
  const page = await menuPage(browser);
  await openSandbox(page);
  await tap(page.getByRole('button', { name: 'Game log', exact: true }));
  const log = page.locator('.game-log'), at = async () => { const box = (await log.boundingBox())!; return { x: Math.round(box.x), y: Math.round(box.y) }; };
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
  };
  const start = await at(), moved = { x: start.x + 200, y: start.y + 70 };
  await drag({ x: start.x + 60, y: start.y + 60 }, { x: moved.x + 60, y: moved.y + 60 });
  await expect.poll(at).toEqual(moved);
  // Closed and opened again, it is where it was left.
  await tap(page.getByRole('button', { name: 'Game log', exact: true }));
  await expect(log).toBeHidden();
  await tap(page.getByRole('button', { name: 'Game log', exact: true }));
  expect(await at()).toEqual(moved);
  // It cannot leave the table, and the arrow keys move it too.
  await drag({ x: moved.x + 20, y: moved.y + 10 }, { x: -300, y: -300 });
  await expect.poll(at).toEqual({ x: 0, y: 0 });
  await page.getByRole('button', { name: 'Move the game log' }).press('ArrowRight');
  await expect.poll(async () => (await at()).x).toBeGreaterThan(0);
});

test('small screens keep the dock and every islet in view', async ({ browser }) => {
  const page = await newSandbox(browser);
  for (const [width, height] of [[844, 390], [375, 553], [320, 460], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: 'Next turn' })).toBeInViewport({ ratio: .95 }); // the tests' stand-in font is wider than the real one
    for (const islet of await page.locator('.islet .islet-sign, .islet-bank').all()) await expect(islet).toBeInViewport({ ratio: .9 });
  }
});

test('the dice chart marks what fair dice would give', async ({ browser }) => {
  const page = await newSandbox(browser);
  await tap(page.getByRole('button', { name: 'Dice rolls' }));
  const chart = page.getByRole('dialog', { name: 'Dice rolls' });
  await expect(chart).toContainText('No rolls yet.');
  await page.keyboard.press('e');
  await tap(page.locator('.dice-rollable'));
  if (!await chart.isVisible()) await tap(page.getByRole('button', { name: 'Dice rolls' })); // a click elsewhere closes it
  await expect(chart).toContainText('1 roll. The line marks');
  await expect(chart.locator('.dice-bar-fair')).toHaveCount(11);
  await expect(chart.locator('.dice-bar-fair').nth(5)).toHaveAttribute('title', /^Fair dice: \d/);
});

test('the menu explains every expansion', async ({ browser }) => {
  const page = await menuPage(browser);
  await page.goto('/');
  await tap(page.getByRole('button', { name: /How to play/ }));
  const help = page.locator('.help');
  await expect(help.getByText('To start, everyone places a settlement')).toBeVisible();
  await tap(help.getByText('Seafarers', { exact: true }));
  await tap(help.getByText('The Fog Islands'));
  await expect(help.getByText('Build a road or ship up to a fog hex')).toBeVisible();
});
