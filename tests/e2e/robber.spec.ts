import { test, expect } from '@playwright/test';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { SEAT_PAINT } from '../../apps/client/src/art';
import { hostTable, joinBots, loadState, menuPage, openStop, sharedSandbox, startGame, tap } from './lobby';

test('a robber spot is the whole hex and leaves its number in view', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const start = createSandboxGame({ id: ids[0]!, name: 'Ada', color: SEAT_PAINT[0] }, 'classic', 1);
  start.phase = 'robber';
  await loadState(page, start, 'the robber moves');
  await page.mouse.move(0, 0); // the shared page keeps the pointer where the last test left it, and a hovered spot is filled

  const spots = page.locator('[data-legal-placement="robber"]');
  await expect(spots).toHaveCount(Object.keys(start.board.hexes).length - 1);
  // Nothing is painted inside a spot, and the number is drawn after it: even a filled spot stays under the number.
  expect(await spots.evaluateAll(all => all.filter(spot => [...spot.children].some(shape => !['none', 'rgba(0, 0, 0, 0)'].includes(getComputedStyle(shape).fill))
    || [...spot.parentElement!.querySelectorAll('.number-token')].some(token => !(spot.compareDocumentPosition(token) & Node.DOCUMENT_POSITION_FOLLOWING))))).toEqual([]);

  // Well away from the middle of the hex still picks it.
  const target = Object.values(start.board.hexes).find(hex => hex.number && hex.id !== start.board.robber)!;
  const spot = page.locator(`[data-hex-id="${target.id}"] [data-legal-placement="robber"]`);
  const { width, height } = (await spot.boundingBox())!;
  await spot.click({ position: { x: width * .06, y: height * .4 } });
  await expect(spot).toHaveClass(/robber-spot-selected/);
  await expect(page.getByRole('dialog', { name: 'Place robber' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(spot).not.toHaveClass(/robber-spot-selected/);
  await tap(spot);
  await tap(page.getByRole('button', { name: 'Confirm robber' }));
  await expect(spots).toHaveCount(0);
});

test('a player has one colour from the lobby to the table, also after an earlier seat left', async ({ browser }) => {
  const page = await menuPage(browser);
  await hostTable(page);
  const [bea] = await joinBots(page, ['Bea', 'Cam', 'Dov']);
  await bea!.room.leave();
  await openStop(page, 'Crew');
  await tap(page.getByRole('button', { name: 'Remove' }));
  const seats = page.locator('.seat:not(.empty-seat)');
  await expect(seats).toHaveCount(3);
  // The style as set: with reduced motion a computed colour still starts from the old one, for an instant.
  const lobby = await page.locator('.seat-avatar').evaluateAll(all => all.map(avatar => (avatar as HTMLElement).style.backgroundColor));
  await startGame(page);
  expect(await page.locator('.islet-flag').evaluateAll(all => all.map(flag => getComputedStyle(flag).fill))).toEqual(lobby);
  expect(new Set(lobby).size).toBe(3);
  await expect(page.locator('.islet-bank').getByRole('img', { name: 'First to 10 points wins' })).toBeVisible();
});
