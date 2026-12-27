import { test, expect, type Browser } from '@playwright/test';
import { hostTable, joinBots, joinTable, menuPage, openStop, startGame, tap } from './lobby';

const MATCHMAKING = '**/matchmake/**';
/** A page whose network can be cut and restored. */
async function guestPage(browser: Browser) {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await page.addInitScript(() => {
    const Socket = window.WebSocket, sockets: WebSocket[] = (window as unknown as { sockets: WebSocket[] }).sockets = [];
    window.WebSocket = class extends Socket { constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); sockets.push(this); } };
  });
  return { page,
    cut: async () => { await page.route(MATCHMAKING, route => route.abort()); await page.evaluate(() => (window as unknown as { sockets: WebSocket[] }).sockets.forEach(socket => socket.close())); },
    restore: () => page.unroute(MATCHMAKING) };
}

test('a dropped connection takes its seat back by itself, and the game goes on', async ({ browser }) => {
  const host = await menuPage(browser), { page: guest, cut, restore } = await guestPage(browser);
  await hostTable(host);
  await joinTable(guest, host.url(), 'Bea');
  await joinBots(host, ['Cam']);
  await startGame(host, guest);
  const notice = guest.getByRole('status').filter({ hasText: 'Taking your seat back' });

  await cut();
  await expect(notice).toBeVisible();
  await expect(guest.locator('.board-camera svg.board')).toBeVisible(); // the table stays in sight
  await expect(host.locator('.islet', { hasText: 'Bea' })).toContainText(/offline/i);
  await restore();
  await expect(notice).toHaveCount(0);
  await expect(host.locator('.islet', { hasText: 'Bea' })).not.toContainText(/offline/i);
  await expect(guest.locator('.islet.self')).toContainText('Bea');

  // One click says something to the whole table.
  await tap(guest.getByRole('button', { name: 'Chat', exact: true }));
  // The newest events fly somewhere else: not over what is being read and written.
  const chat = (await guest.locator('.chat-box').boundingBox())!;
  for (const flag of await guest.locator('.log-news li').all()) { const box = await flag.boundingBox(); if (box) expect(box.x >= chat.x + chat.width || box.x + box.width <= chat.x || box.y >= chat.y + chat.height || box.y + box.height <= chat.y).toBe(true); }
  await tap(guest.getByRole('group', { name: 'Quick messages' }).getByRole('button', { name: 'Nice move!' }));
  for (const page of [guest, host]) await expect(page.locator('.bubble')).toHaveText('Nice move!');

  // Leaving is a choice: nothing brings the player back, and no error is shown.
  await tap(guest.getByRole('button', { name: 'Table menu' }));
  await tap(guest.getByRole('button', { name: 'Leave table' }));
  await tap(guest.getByRole('group', { name: 'Leave the table?' }).getByRole('button', { name: 'Leave' }));
  await expect(guest.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  await expect(host.locator('.islet', { hasText: 'Bea' })).toContainText(/offline/i);
  await expect(guest.getByRole('alert')).toHaveCount(0);
  await guest.context().close();
});

test('a seat that was given away is not taken back', async ({ browser }) => {
  const host = await menuPage(browser), { page: guest, cut, restore } = await guestPage(browser);
  await hostTable(host);
  await joinTable(guest, host.url(), 'Bea');
  await openStop(host, 'Crew');
  await cut();
  await tap(host.locator('.seat', { hasText: 'Bea' }).getByRole('button', { name: 'Remove' }));
  await joinBots(host, ['Cam', 'Dee', 'Eve']); // the table is full
  await restore();
  await expect(guest.getByRole('alert')).toContainText('Lobby is full');
  await expect(guest.getByRole('button', { name: /Join a table/ })).toBeVisible();
  await guest.context().close();
});

test('the invite link is copied where the page has no clipboard, as over plain http', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.execCommand = command => { (window as unknown as { copied: string }).copied = `${command} ${(document.activeElement as HTMLTextAreaElement).value}`; return true; };
  });
  await hostTable(page);
  await tap(page.getByRole('button', { name: 'Copy invite link' }));
  await expect(page.getByRole('button', { name: 'Copy invite link' })).toContainText('Copied');
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`copy ${page.url()}`);
});
