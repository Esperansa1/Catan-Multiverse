import { test, expect, type Page } from '@playwright/test';
import { flights, hand, hostTable, joinTable, menuPage, openStop, place, played, roll, settleRoll } from './lobby';

const names = ['Ada', 'Bea', 'Cam'];
const label = (card: string) => card[0]!.toUpperCase() + card.slice(1);
/** The settlement spot nearest the middle of the island: it touches three hexes, so at least two pay a card. */
const central = async (page: Page) => {
  const spots = page.locator('[data-legal-placement="settlement"]');
  return spots.nth(await spots.evaluateAll(nodes => {
    const board = document.querySelector('svg.board')!.getBoundingClientRect();
    const off = nodes.map(node => { const box = node.getBoundingClientRect();
      return Math.hypot(box.x + box.width / 2 - board.x - board.width / 2, box.y + box.height / 2 - board.y - board.height / 2); });
    return off.indexOf(Math.min(...off));
  }));
};

test('three browsers share a private room: lobby, setup, chat, a roll, dice stats, the camera and trades', async ({ browser }) => {
  // Two tabs of one browser and a second browser: seats never mix.
  const contexts = await Promise.all([1, 2].map(() => browser.newContext()));
  const pages = [await contexts[0]!.newPage(), await contexts[0]!.newPage(), await contexts[1]!.newPage()];
  const [ada, bea, cam] = pages as [Page, Page, Page];
  try {
    await ada.goto('/');
    await expect(ada.getByRole('heading', { name: 'OrCatan' })).toBeVisible();
    await hostTable(ada);
    await joinTable(bea, ada.url(), 'Bea');
    for (const page of [ada, bea]) await page.getByRole('button', { name: 'Ready to sail' }).click();
    await expect(ada.getByRole('status')).toContainText('Waiting for 1 more player');
    await openStop(ada, 'Crew');
    await expect(ada.getByRole('button', { name: /Start game/ })).toBeDisabled();
    await joinTable(cam, ada.url(), 'Cam');
    await expect(ada.locator('.seat:not(.empty-seat)')).toHaveCount(3);

    // Lobby chat reaches every seat.
    await bea.getByLabel('Chat message').fill('Hello from Bea');
    await bea.getByRole('button', { name: 'Send' }).click();
    for (const page of pages) await expect(page.getByRole('list', { name: 'Chat' })).toContainText('Hello from Bea');

    await cam.getByRole('button', { name: 'Ready to sail' }).click();
    await ada.getByRole('button', { name: /Start game/ }).click();
    for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();
    // Bea's tab is in the background: her turn marks the tab title.
    await bea.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));

    for (const [step, player] of [0, 1, 2, 2, 1, 0].entries()) {
      const page = pages[player]!;
      await expect(page.locator('.hud-turn strong')).toHaveText(`${names[player]}'s turn`);
      await expect(page.locator('.islet.current')).toContainText(names[player]!);
      const spot = page.locator('[data-legal-placement="settlement"]').first();
      await expect(spot).toBeVisible();
      if (step === 0) {
        // Neither a right click nor a drag that starts on a spot opens its menu.
        await spot.click({ button: 'right' });
        await expect(page.locator('.placement-menu')).toHaveCount(0);
        const bounds = (await spot.boundingBox())!;
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await page.mouse.down();
        await page.mouse.move(bounds.x + bounds.width / 2 + 40, bounds.y + bounds.height / 2 + 20);
        await page.mouse.up();
        await expect(page.locator('.placement-menu')).toHaveCount(0);
        await spot.click();
        await expect(page.getByRole('dialog', { name: 'Place settlement' })).toBeVisible();
        await page.getByRole('button', { name: 'Confirm settlement' }).click();
        await page.locator('[data-legal-placement="road"]').first().click();
        await expect(page.getByRole('dialog', { name: 'Place road' })).toBeVisible();
        await page.getByRole('button', { name: 'Confirm road' }).click();
      } else if (step === 1) {
        await expect.poll(() => page.title()).toMatch(/^Your turn · /);
        // Hovering a spot previews the settlement; a double click places it with no confirm step.
        await spot.hover({ force: true });
        await expect(page.locator('image.placement-ghost')).toHaveAttribute('href', /settlement_/);
        const pieces = await page.locator('.board-piece').count();
        await page.locator('[data-legal-placement="settlement"]').nth(5).dblclick({ force: true });
        await expect(page.locator('.board-piece')).toHaveCount(pieces + 1);
        await page.locator('[data-legal-placement="road"]').first().dblclick({ force: true });
      } else {
        await place(page, 'settlement', step > 2 ? await central(page) : spot);
        if (step > 2) await expect.poll(async () => Object.values(await hand(page)).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
        await place(page, 'road');
      }
    }

    // The table before the first roll: whose turn it is, the log, the players' islets, and the supply.
    await expect(ada.getByRole('button', { name: /Roll dice/ })).toBeEnabled();
    await expect(ada.locator('.dice-rollable')).toBeVisible();
    await expect(bea.locator('.islet.current')).toContainText('Ada');
    await expect(bea.locator('.dice-rollable')).toHaveCount(0);
    await expect(ada.locator('.game-log')).toBeHidden();
    await ada.getByRole('button', { name: 'Game log', exact: true }).click();
    await expect(ada.locator('.log-entries .log-name').first()).toBeVisible();
    await expect(ada.locator('.log-entries .log-cards img').first()).toBeVisible();
    await ada.getByRole('button', { name: 'Game log', exact: true }).click();
    await expect(ada.locator('.game-log')).toBeHidden();
    await expect(ada.locator('.islet.self')).toHaveCount(1);
    await expect(ada.locator('.command-button .supply-badge')).toHaveText(['13', '3', '4']);
    await expect(ada.locator('svg.board image[href$="settlement_red.svg"]')).not.toHaveCount(0);
    const handBounds = await ada.locator('.hand-panel').boundingBox(), actionBounds = await ada.locator('.dock-actions').boundingBox();
    expect(handBounds!.x).toBeLessThan(actionBounds!.x);
    expect(await ada.locator('.command-button').first().evaluate(button => getComputedStyle(button).borderWidth)).toBe('0px');
    const cardRatio = await ada.locator('.resource-grid .resource img').first().evaluate(element => {
      const { width, height } = element.getBoundingClientRect();
      return width / height;
    });
    expect(cardRatio).toBeCloseTo(292 / 406, 1);
    const ownId = await ada.locator('.islet.self').getAttribute('data-player-hand');
    await ada.locator(`svg.board g[data-vertex-id][data-owner-id="${ownId}"]`).first().click();
    await expect(ada.getByRole('dialog', { name: 'Place city' })).toBeVisible();
    await expect(ada.locator('.placement-cost .missing')).not.toHaveCount(0);
    await ada.keyboard.press('Escape');
    await expect(ada.getByRole('dialog', { name: 'Place city' })).toHaveCount(0);

    await roll(ada);
    // Every player sees the same single roll in the histogram, behind the HUD chart button.
    for (const page of pages) {
      const statsButton = page.getByRole('button', { name: 'Dice rolls' });
      await expect(statsButton.locator('.hud-dot')).toBeVisible();
      await statsButton.click();
      await expect(page.locator('.dice-bar-count', { hasText: '1' }).first()).toBeVisible();
      const counts = await page.locator('.dice-bar-count').allTextContents();
      expect(counts.map(Number).reduce((a, b) => a + b, 0)).toBe(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Dice rolls' })).toHaveCount(0);
    }
    // Chat: Cam writes on their own islet. Ada sees a bubble there, and finds the message again when writing.
    await cam.getByRole('button', { name: 'Chat' }).click();
    await cam.getByLabel('Chat message').fill('Trade?');
    await cam.getByRole('button', { name: 'Send' }).click();
    await expect(ada.locator('.bubble')).toHaveText('Trade?');
    await expect(ada.locator('foreignObject .bubble'), 'Safari draws it in the wrong place there').toHaveCount(0);
    expect(await ada.locator('.bubble').evaluate(bubble => { const { x, y, width, height } = bubble.getBoundingClientRect(); return bubble.contains(document.elementFromPoint(x + width / 2, y + height / 2)); }), 'what lies under a bubble can be clicked').toBe(false);
    await expect(ada.locator('.islet-unread')).toHaveCount(1);
    await ada.getByRole('button', { name: 'Chat' }).click();
    await expect(ada.getByRole('list', { name: 'Chat' })).toContainText('Trade?');
    await expect(ada.locator('.islet-unread')).toHaveCount(0);
    await ada.keyboard.press('Escape');
    await expect(ada.locator('.islet-talk')).toBeFocused();
    await expect(ada.locator('.chat-box')).toHaveCount(0);
    await cam.keyboard.press('Escape');
    await settleRoll(ada);

    const camera = () => ada.locator('.board-camera').evaluate(element => getComputedStyle(element).transform);
    const beforePan = await camera();
    const stage = (await ada.locator('.board-stage').boundingBox())!;
    await ada.mouse.move(stage.x + 60, stage.y + 100);
    await ada.mouse.down();
    await ada.mouse.move(stage.x + 100, stage.y + 115);
    await ada.mouse.up();
    await expect.poll(camera).not.toBe(beforePan);
    const board = ada.locator('svg.board');
    await board.click();
    await expect(board).toBeVisible();
    await ada.keyboard.press('Escape');
    const beforeZoom = (await board.boundingBox())!;
    await ada.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThan(beforeZoom.width);

    // An open offer: the cost tooltip, the wildcard request, and the other player's answer panel, which stays on the board.
    await ada.getByRole('button', { name: 'Road' }).hover();
    await expect(ada.locator('.cost-tip').filter({ visible: true })).toHaveCount(1);
    await ada.locator('.hand-panel .resource:enabled').first().click();
    const trade = ada.getByRole('dialog', { name: 'Trade' });
    await trade.getByRole('button', { name: 'Request any resource' }).click();
    await trade.getByRole('button', { name: 'Offer to everyone' }).click();
    const offer = bea.getByRole('status', { name: 'Trade offer' });
    await expect(offer).toBeVisible();
    const beaStage = (await bea.locator('.board-stage').boundingBox())!, panel = (await offer.boundingBox())!;
    expect(panel.x + panel.width).toBeLessThanOrEqual(beaStage.x + beaStage.width);
    // Chatting goes on meanwhile: no offer lies over what somebody says or writes.
    await ada.getByRole('button', { name: 'Chat', exact: true }).click();
    await ada.getByLabel('Chat message').fill('Brick for that?');
    const speechClear = (page: Page) => page.evaluate(() => { const offer = document.querySelector('.offer-bubble')!.getBoundingClientRect(), all = [...document.querySelectorAll('.islet-bubbles .bubble')].map(said => said.getBoundingClientRect());
      return all.length > 0 && all.every(said => said.right <= offer.left || offer.right <= said.left || said.bottom <= offer.top || offer.bottom <= said.top); });
    await expect.poll(() => speechClear(ada)).toBe(true);
    const size = ada.viewportSize()!;
    await ada.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => ada.locator('.bubble:has(.chat-box)').evaluate(box => box.getBoundingClientRect().top), 'a low page shows all of the chat').toBeGreaterThanOrEqual(0);
    await ada.setViewportSize(size);
    await ada.getByLabel('Chat message').press('Enter');
    await expect(bea.locator('.bubble', { hasText: 'Brick for that?' })).toBeVisible();
    await expect.poll(() => speechClear(bea)).toBe(true);
    await ada.getByLabel('Chat message').press('Escape');
    await bea.getByRole('button', { name: 'Reject' }).click();
    await played(ada, () => ada.getByRole('button', { name: 'Cancel trade offer' }).click());

    // A player trade: both traders see their gained cards face up; the third player only sees card backs.
    const [mine, hers] = [await hand(ada), await hand(bea)];
    const [give, get] = Object.keys(mine).flatMap(give => Object.keys(hers).map(get => [give, get] as const))
      .find(([give, get]) => give !== get && mine[give]! > 0 && hers[get]! > 0)!;
    for (const page of pages) await expect(page.locator('.resource-flight')).toHaveCount(0);
    await ada.keyboard.press('t');
    if (await trade.getByRole('button', { name: 'Clear' }).isEnabled()) await trade.getByRole('button', { name: 'Clear' }).click();
    await trade.getByLabel(`Give ${label(give)}`, { exact: true }).click();
    await trade.getByLabel(`Receive ${label(get)}`, { exact: true }).click();
    await trade.getByRole('button', { name: 'Offer to everyone' }).click();
    await bea.getByRole('button', { name: 'Accept', exact: true }).click();
    await ada.getByLabel('Accept trade with Bea').click();
    await expect.poll(() => flights(ada)).toContain(`/card_${get}.svg`);
    await expect.poll(() => flights(bea)).toContain(`/card_${give}.svg`);
    await expect.poll(() => flights(cam)).toContain('/card_rescardback.svg');
    expect((await flights(cam)).filter(src => src !== '/card_rescardback.svg')).toEqual([]);

    // The trade table also fits a phone.
    await ada.setViewportSize({ width: 390, height: 844 });
    await ada.getByRole('button', { name: 'Trade', exact: true }).click();
    await expect(trade).toBeVisible();
    await ada.getByRole('button', { name: 'Close trade' }).click();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('a saved seat reconnects explicitly from another tab', async ({ browser }) => {
  const host = await menuPage(browser);
  await hostTable(host);
  await openStop(host, 'Crew');
  await expect(host.locator('.seat:not(.empty-seat)')).toHaveCount(1);

  const secondTab = await host.context().newPage();
  await secondTab.goto(host.url());
  await expect(secondTab.getByRole('button', { name: 'Reconnect to my saved seat' })).toBeVisible();
  await secondTab.getByRole('button', { name: 'Reconnect to my saved seat' }).click();
  await openStop(secondTab, 'Crew');
  await expect(secondTab.locator('.seat:not(.empty-seat)')).toHaveCount(1);
  await expect(secondTab.locator('.seat-name').first()).toContainText('Ada');
  await expect(host.getByRole('alert')).toContainText('Connection lost');
  await secondTab.close();
});
