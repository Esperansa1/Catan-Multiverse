import { test, expect, type Browser, type Page } from '@playwright/test';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { SCENES } from './asset-scenes';
import { loadState, sharedSandbox } from './lobby';

const LONG_NAME = 'Bartholomew the Longname';
/** A table with a long name, both awards on one islet and a hidden bank. */
async function table(browser: Browser) {
  const { page, ids } = await sharedSandbox(browser);
  const state = createSandboxGame({ id: ids[0]!, name: 'Ada', color: '#d36b4c' }, 'classic', 1);
  state.players[1]!.name = LONG_NAME; state.players[1]!.playedKnights = 3;
  state.longestRoad = state.largestArmy = ids[1]!; state.targetScore = 12; state.settings.hideBank = true; state.bank.ore = 0;
  await loadState(page, state, 'awards');
  const islet = page.locator(`[data-player-hand="${ids[1]}"]`);
  return { page, state, ids, islet, button: islet.getByRole('button', { name: `Look closer at ${LONG_NAME}` }), bank: page.getByRole('button', { name: 'Look closer at the bank' }), card: page.getByRole('tooltip') };
}

test('an islet shows its awards; a click shows a card with everything in words', async ({ browser }) => {
  const { page, islet, button, bank, card } = await table(browser);
  await expect(islet.getByRole('img', { name: /^(Longest Road|Largest Army), 2 points$/ })).toHaveCount(2);
  await expect(page.locator('.islet .medal')).toHaveCount(2);
  await expect(page.getByRole('img', { name: /^First to/ }), 'a sandbox has no winner').toHaveCount(0);

  await button.click();
  await expect(card).toContainText(LONG_NAME);
  await expect(card).toContainText(/\d victory points/);
  await expect(card.getByRole('listitem')).toHaveText([/\+2points for Longest Road/, /\+2points for Largest Army/, /^\d+resource cards$/, /^\d+development cards$/, '3Knights played', /^\d+Connected roads$/]);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  // A bank that keeps its counts hidden keeps them hidden here too.
  await bank.click();
  await expect(card.getByRole('listitem')).toHaveText(['?Brick', '?Lumber', '?Wool', '?Grain', '0Ore', /^\d+Development cards$/]);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset board view' }).click();

  await bank.press('Enter');
  await expect(card).toBeVisible();
  await bank.press('Enter');
  await expect(card).toHaveCount(0);
});

test('resting the mouse on an islet shows its card until the mouse leaves, and dragging the board closes it', async ({ browser }) => {
  const { page, button, card } = await table(browser);
  await button.hover(); // once the board stands still
  const box = (await button.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await expect(card).toBeVisible();
  await page.mouse.move(x + box.width, y);
  await expect(card).toHaveCount(0);

  await button.click();
  await expect(card).toBeVisible();
  await page.mouse.down(); await page.mouse.move(x + 60, y + 30, { steps: 4 });
  await expect(card).toHaveCount(0);
  await page.mouse.up();
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset board view' }).click();
});

/** Clicks every islet and the bank in turn, in one visit to the page because there are over fifty, and lists what is wrong. */
const cardProblems = (page: Page) => page.evaluate(async () => {
  const buttons = [...document.querySelectorAll('.islets [aria-label^="Look closer"]')], cards = () => [...document.querySelectorAll('[role="tooltip"]')];
  const problems = buttons.length > 1 ? [] : ['no islets'];
  for (const button of buttons) {
    const name = button.getAttribute('aria-label'), { x, y, width, height } = button.getBoundingClientRect();
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    if (hit !== button) { problems.push(`${name}: covered`); continue; }
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(done => setTimeout(done));
    const [card, ...more] = cards(), box = card?.getBoundingClientRect();
    if (!box || more.length) problems.push(`${name}: ${cards().length} cards`);
    else if (!box.width || box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) problems.push(`${name}: off the screen`);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(done => setTimeout(done));
    if (cards().length) problems.push(`${name}: stays open`);
  }
  return problems;
});

test('every card fits on small screens', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  for (const scene of ['cities-knights-ship', 'traders-barbarians', 'explorers-pirates']) {
    await loadState(page, SCENES.find(({ name }) => name === scene)!.build(ids), scene);
    for (const [width, height] of [[390, 844], [844, 390], [320, 460]] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => cardProblems(page), `${scene} ${width}x${height}`).toEqual([]); // the board eases into a new window size
    }
  }
});

test('a click on a pinned card closes it and leaves what lies under it alone', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 844, height: 390 });
  await loadState(page, SCENES.find(({ name }) => name === 'traders-barbarians')!.build(ids), 'a card over the dock');
  const trade = page.getByRole('button', { name: 'Trade', exact: true }), card = page.getByRole('tooltip');
  await page.locator(`[data-player-hand="${ids[1]}"]`).getByRole('button', { name: /^Look closer/ }).click();
  const over = (await card.boundingBox())!, under = (await trade.boundingBox())!;
  const x = Math.max(over.x, under.x) + 8, y = Math.max(over.y, under.y) + 8;
  expect(x < Math.min(over.x + over.width, under.x + under.width) && y < Math.min(over.y + over.height, under.y + under.height), 'the card lies over the Trade button').toBe(true);
  await page.mouse.click(x, y);
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Trade' })).toHaveCount(0);
  await page.mouse.click(x, y);
  await expect(page.getByRole('dialog', { name: 'Trade' })).toBeVisible();
});

test('while a player can be robbed, their islet robs instead of showing its card, from the keyboard too', async ({ browser }) => {
  const { page, state, ids: [owner], card } = await table(browser);
  const hex = Object.values(state.board.hexes).find(h => h.id !== state.board.robber && !state.players[0]!.settlements.some(v => h.vertices.includes(v)))!;
  state.players[1]!.settlements = [hex.vertices[0]!]; state.players[2]!.settlements = [hex.vertices[2]!];
  await loadState(page, { ...state, phase: 'robber' }, 'whom to rob');
  const robber = page.locator('.board-robber-slide'), from = await robber.getAttribute('style');
  await page.locator(`[data-hex-id="${hex.id}"] [data-legal-placement="robber"]`).click();
  await page.getByRole('button', { name: 'Confirm robber' }).click();
  await expect(page.locator('.islet.robbable')).toHaveCount(2);
  await expect(page.locator('.turn-prompt')).toContainText('Choose whom to rob');
  await expect(robber, 'it already stands on the chosen hex').not.toHaveAttribute('style', from!);
  await expect(page.locator(`[data-player-hand="${owner}"]`).getByRole('button', { name: /^Rob / })).toHaveCount(0);
  const rob = page.getByRole('button', { name: `Rob ${LONG_NAME}` });
  await rob.focus(); await page.keyboard.press('Space');
  await expect(page.locator('.islet.robbable')).toHaveCount(0);
  await expect(page.locator('.log-entries')).toContainText(`stole a card from ${LONG_NAME}`);
  await expect(card).toHaveCount(0);
});
