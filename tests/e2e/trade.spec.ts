import { test, expect, type Locator, type Page } from '@playwright/test';
import { MAPS, ck, createGame, type GameState, type TradeOffer } from '@hex/rules';
import { SCENES } from './asset-scenes';
import { loadState, sharedSandbox } from './lobby';

/** The trade tray, an open offer at the islets, and where the table's questions lie, on prepared Cities & Knights tables. */
const scene = (ids: string[]) => SCENES.find(scene => scene.name === 'cities-knights-trade')!.build(ids.slice(0, 4));
const offerFrom = (state: GameState, seat: number, offer: Partial<GameState['offers'][number]>) => {
  state.turn = seat;
  state.offers = [{ id: 1, from: state.players[seat]!.id, give: { wool: 1 }, receive: {}, receiveAny: false, responses: {}, ...offer }];
  state.nextOfferId = 2;
  return state;
};
const islet = (page: Page, id: string) => page.locator(`.islet[data-player-hand="${id}"]`);
const box = async (locator: Locator) => (await locator.boundingBox())!;
type Box = Awaited<ReturnType<typeof box>>;
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const drag = async (page: Page, dx: number, dy: number) => {
  const stage = await box(page.locator('.board-stage'));
  const x = stage.x + (dx > 0 ? 70 : stage.width - 20), y = stage.y + (dy > 0 ? 330 : stage.height - 130);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up();
};

test('the trade tray lies low over the dock and leaves every islet, the dice and the zoom buttons free', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 1440, height: 900 });
  await loadState(page, scene(ids), 'trade tray');
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  const tray = page.getByRole('dialog', { name: 'Trade' });
  await expect(async () => {
    const at = await box(tray), dock = await box(page.locator('.game-dock'));
    expect(at.height).toBeLessThanOrEqual(130);
    expect(at.y + at.height).toBeLessThanOrEqual(dock.y);
    for (const other of await page.locator('.islet, .dice-display, .board-zoom').all()) expect(overlap(at, await box(other))).toBe(false);
  }).toPass({ timeout: 5_000 });

  // On phones each side keeps to one row, over the dock.
  for (const [width, height, rows] of [[390, 844, 2], [844, 390, 1]] as const) {
    await page.setViewportSize({ width, height });
    const cards = tray.getByRole('button', { name: /^(Give|Receive|Request) / });
    await expect(cards).toHaveCount(17);
    await expect(async () => {
      const boxes = await Promise.all((await cards.all()).map(box)), dock = await box(page.locator('.game-dock'));
      expect(new Set(boxes.map(card => Math.round(card.y))).size).toBe(rows);
      for (const at of [...boxes, await box(tray)]) { expect(at.x).toBeGreaterThanOrEqual(0); expect(at.x + at.width).toBeLessThanOrEqual(width); expect(at.y + at.height).toBeLessThanOrEqual(dock.y); }
    }).toPass({ timeout: 5_000 });
  }
  // A card cannot be traded for the same card.
  const receive = tray.getByRole('button', { name: 'Receive Ore', exact: true });
  await expect(receive).toBeEnabled();
  await tray.getByRole('button', { name: 'Give Ore', exact: true }).click();
  await expect(receive).toBeDisabled();
  await tray.getByRole('button', { name: 'Close trade' }).click();
});

test('an offer speaks at the islet of its maker, and an open one is paid with a card the viewer has', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 1440, height: 900 });
  const state = offerFrom(scene(ids), 2, { give: { wool: 2 }, receiveAny: true });
  Object.assign(state.players[0]!.hand, { brick: 0, lumber: 1, wool: 1, grain: 0, ore: 1 });
  await loadState(page, state, 'an open offer');
  const offer = page.getByRole('status', { name: 'Trade offer' }), accept = offer.getByRole('button', { name: 'Accept' });
  await expect(offer.getByRole('img', { name: '2 Wool' })).toBeVisible();
  await expect(async () => {
    const at = await box(offer), home = await box(islet(page, ids[2]!));
    expect(overlap(at, home)).toBe(false);
    const gap = (a: number, size: number, b: number, other: number) => Math.max(a - b - other, b - a - size);
    expect(Math.max(gap(at.x, at.width, home.x, home.width), gap(at.y, at.height, home.y, home.height)), 'right beside its islet').toBeLessThan(30);
    for (const id of [0, 1, 3].map(seat => ids[seat]!)) {
      const other = await box(islet(page, id));
      const covered = Math.max(0, -gap(at.x, at.width, other.x, other.width)) * Math.max(0, -gap(at.y, at.height, other.y, other.height));
      expect(covered / other.width / other.height, 'the other players stay in view').toBeLessThan(.3);
    }
  }).toPass({ timeout: 5_000 });

  // Commodities cannot pay for an open offer, and neither can the offered card itself or a resource the viewer has run out of.
  await expect(offer.getByRole('button', { name: /^Pay with/ })).toHaveCount(2);
  await expect(offer.getByRole('button', { name: 'Pay with Lumber' })).toHaveAttribute('aria-pressed', 'true');
  await offer.getByRole('button', { name: 'Pay with Ore' }).click();
  await accept.click();
  await expect(offer).toContainText('Accepted. Cam chooses');
  await expect(accept).toBeDisabled();
  await offer.getByRole('button', { name: 'Pay with Lumber' }).click();
  await expect(accept, 'another card is a new answer').toBeEnabled();
  await offer.getByRole('button', { name: 'Reject' }).click();
  await expect(offer).toContainText('You rejected this');

  await loadState(page, offerFrom(scene(ids), 2, { receive: { ore: 3 } }), 'too dear');
  await expect(offer).toContainText('You are missing 1 Ore');
  await expect(accept).toBeDisabled();
});

test('the replies to an offer appear at the islets and stay reachable however far the board is dragged', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 1440, height: 900 });
  await loadState(page, offerFrom(scene(ids), 0, { receiveAny: true, responses: { [ids[1]!]: { status: 'accepted', resource: 'ore' }, [ids[2]!]: { status: 'accepted', resource: 'grain' }, [ids[3]!]: { status: 'rejected' } } }), 'replies');
  const signs = page.locator('.trade-offers > *'), stage = page.locator('.board-stage');
  const bea = page.getByRole('button', { name: 'Accept trade with Bea' }), cam = page.getByRole('button', { name: 'Accept trade with Cam' }), dov = page.getByRole('img', { name: 'Dov: rejected' });
  await expect(signs).toHaveCount(4);
  await expect(async () => {
    for (const [sign, id] of [[bea, ids[1]!], [cam, ids[2]!], [dov, ids[3]!]] as const) expect(overlap(await box(sign), await box(islet(page, id)))).toBe(true);
  }).toPass({ timeout: 5_000 });

  for (const [dx, dy] of [[0, -600], [0, -600], [1200, 0], [1200, 0]] as const) {
    await drag(page, dx, dy);
    await expect(async () => {
      const area = await box(stage), boxes = await Promise.all((await signs.all()).map(box));
      boxes.forEach((at, i) => {
        expect(at.x).toBeGreaterThanOrEqual(area.x); expect(at.y).toBeGreaterThanOrEqual(area.y);
        expect(at.x + at.width).toBeLessThanOrEqual(area.x + area.width); expect(at.y + at.height).toBeLessThanOrEqual(area.y + area.height);
        for (const other of boxes.slice(i + 1)) expect(overlap(at, other)).toBe(false);
      });
    }).toPass({ timeout: 5_000 });
  }
  await expect(cam, 'far from its islet, a reply says whose it is').toContainText('Cam');
  await cam.click();
  await expect(page.locator('.last-event')).toContainText('traded with Cam');
  await expect(signs).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset board view' }).click();
});

/** Three offers of one seat: the first two count on the same wool. */
const threeFrom = (state: GameState, seat: number, responses: GameState['offers'][number]['responses'][] = [{}, {}, {}]) => {
  Object.assign(state.players[seat]!.hand, { wool: 1, lumber: 2 });
  offerFrom(state, seat, {});
  const from = state.players[seat]!.id;
  const terms: Partial<TradeOffer>[] = [{ give: { wool: 1 }, receive: { ore: 1 } }, { give: { wool: 1 }, receive: { grain: 1 } }, { give: { lumber: 2 }, receive: {}, receiveAny: true }];
  state.offers = terms.map((offer, i) => ({ id: i + 1, from, give: {}, receive: {}, receiveAny: false, ...offer, responses: responses[i]! }));
  state.nextOfferId = 4;
  return state;
};
/** Nothing of an offer may lie off the board or under another sign, or its button could not be pressed. */
const expectReachable = async (page: Page) => expect(async () => {
  const area = await box(page.locator('.board-stage')), signs = await Promise.all((await page.locator('.trade-offers > *').all()).map(box));
  signs.forEach((at, i) => {
    expect(at.x).toBeGreaterThanOrEqual(area.x); expect(at.y).toBeGreaterThanOrEqual(area.y);
    expect(at.x + at.width).toBeLessThanOrEqual(area.x + area.width); expect(at.y + at.height).toBeLessThanOrEqual(area.y + area.height);
    for (const other of signs.slice(i + 1)) expect(overlap(at, other)).toBe(false);
  });
  for (const button of await page.locator('.trade-offers button:enabled').all()) await button.click({ trial: true, timeout: 1_000 });
}).toPass({ timeout: 10_000 });

test('several offers of one player are answered one by one', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 1440, height: 900 });
  const state = threeFrom(scene(ids), 2);
  Object.assign(state.players[0]!.hand, { brick: 1, lumber: 0, wool: 0, grain: 1, ore: 0 });
  await loadState(page, state, 'three offers');
  const offers = page.getByRole('status', { name: 'Trade offers' }), nth = (n: number) => offers.getByRole('group', { name: `Offer ${n}` });
  await expect(offers.getByRole('group')).toHaveCount(3);
  await expect(nth(1)).toContainText('You are missing 1 Ore');
  await nth(2).getByRole('button', { name: 'Accept' }).click();
  await expect(nth(2)).toContainText('Accepted. Cam chooses');
  await nth(3).getByRole('button', { name: 'Pay with Brick' }).click();
  await nth(3).getByRole('button', { name: 'Reject' }).click();
  await expect(nth(3)).toContainText('You rejected this');
  await expect(nth(2), 'the other answer stays').toContainText('Accepted. Cam chooses');
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]] as const) { await page.setViewportSize({ width, height }); await expectReachable(page); }
});

test('the maker of several offers picks a partner for each, and a trade withdraws the ones it used up', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser, { width: 1440, height: 900 });
  const yes = { status: 'accepted' } as const, [, bea, cam, dov] = ids as [string, string, string, string];
  const state = threeFrom(scene(ids), 0, [{ [bea]: yes, [cam]: yes }, { [bea]: yes, [dov]: { status: 'rejected' } }, { [bea]: { ...yes, resource: 'ore' } }]);
  Object.assign(state.players[1]!.hand, { ore: 2, grain: 1 });
  await loadState(page, state, 'three offers with answers');
  const offers = page.getByRole('status', { name: 'Trade offer' }), rows = page.locator('.offer-row'), islets = page.locator('.trade-offers > .offer-reply');
  await expect(rows).toHaveCount(3);
  // The upright phone comes last: only once the signs lie still can the tiles be counted, because a page being resized shows them all for a moment.
  for (const [width, height] of [[844, 390], [1440, 900], [390, 844]] as const) { await page.setViewportSize({ width, height }); await expectReachable(page); }
  // On a phone their maker still reaches the board, to build on it and to drag the rest of it into view.
  const uncovered = async () => {
    const bubble = await box(offers), tiles = await Promise.all((await page.locator('[data-hex-id]').all()).map(box));
    return tiles.map(at => !overlap({ x: at.x + at.width / 2, y: at.y + at.height / 2, width: 0, height: 0 }, bubble));
  };
  const clear = await uncovered();
  expect(clear.filter(Boolean).length).toBeGreaterThan(clear.length / 2);
  await page.mouse.move(15, 280); await page.mouse.down(); await page.mouse.move(15, 170, { steps: 4 }); await page.mouse.up();
  await expect(async () => expect(await uncovered()).not.toContain(false)).toPass({ timeout: 5_000 });
  await page.getByRole('button', { name: 'Reset board view' }).click();
  const second = offers.getByRole('group', { name: 'Offer 2' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(second.getByRole('img', { name: 'Dov: rejected' })).toBeVisible();

  // No fourth offer before one of the three is gone.
  await page.getByRole('button', { name: 'Trade', exact: true }).click();
  const tray = page.getByRole('dialog', { name: 'Trade' }), offer = tray.getByRole('button', { name: 'Offer to everyone' });
  await tray.getByRole('button', { name: 'Give Lumber' }).click();
  await tray.getByRole('button', { name: 'Receive Brick' }).click();
  await expect(offer).toBeDisabled();
  await expect(offer).toHaveAttribute('title', /You have 3 open offers/);

  await second.getByRole('button', { name: 'Accept trade with Bea' }).click();
  await expect(page.locator('.last-event')).toContainText('traded with Bea');
  await expect(rows, 'both offers of the wool are gone').toHaveCount(1);
  await expect(offers.getByRole('img', { name: '2 Lumber' })).toBeVisible();
  await expect(islets, 'a single offer has its answers at the islets again').toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Accept trade with Bea' })).toBeVisible();
  await expect(offer).toBeEnabled();
  await tray.getByRole('button', { name: 'Clear' }).click();
  await tray.getByRole('button', { name: 'Close trade' }).click();
  await offers.getByRole('button', { name: 'Cancel trade offer' }).click();
  await expect(rows).toHaveCount(0);

  // A knight played meanwhile: the offers wait until the robber stands.
  const robbing = threeFrom(scene(ids), 0); robbing.phase = 'robber'; robbing.afterRobberPhase = 'action'; ck(robbing).attacked = true;
  await loadState(page, robbing, 'the robber first');
  await expect(page.locator('[data-legal-placement="robber"]').first()).toBeVisible();
  await expect(page.locator('.trade-offers')).toHaveCount(0);
  const free = Object.values(robbing.board.hexes).find(hex => hex.id !== robbing.board.robber && !['sea', 'fog'].includes(hex.terrain)
    && !robbing.players.slice(1).some(player => [...player.settlements, ...player.cities].some(at => hex.vertices.includes(at))))!;
  await page.locator(`[data-hex-id="${free.id}"] [data-legal-placement="robber"]`).click();
  await page.getByRole('button', { name: 'Confirm robber' }).click();
  await expect(rows).toHaveCount(3);
});

test('an open offer hides no cards and no names of the others, and three leave most of the island free', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const { players, ...rest } = createGame(ids.slice(0, 6).map((id, i) => ({ id, name: `P${i}` })), MAPS.find(map => !map.expansions.length && map.supportedPlayers.includes(6))!.id, 5);
  const state = { ...rest, players, phase: 'action', turn: 0 } as GameState; players[0]!.hand.wool = 1;
  await loadState(page, offerFrom(state, 0, { receive: { ore: 1 } }), 'one offer');
  for (const [width, height] of [[1280, 720], [390, 844], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.offer-reply.waiting')).toHaveCount(5);
    await expect(async () => {
      const signs = await Promise.all((await page.locator('.trade-offers > *').all()).map(box));
      for (const id of ids.slice(1, 6)) for (const part of await islet(page, id).locator('.islet-name, .islet-count').all())
        for (const sign of signs) expect(overlap(sign, await box(part)), `${width} wide`).toBe(false);
    }).toPass({ timeout: 10_000 });
  }
  const yes = Object.fromEntries(ids.slice(1, 6).map(id => [id, { status: 'accepted' as const }]));
  await loadState(page, threeFrom(state, 0, [yes, yes, yes]), 'three offers');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(async () => {
    const at = await box(page.locator('.offer-bubble')), tiles = await Promise.all((await page.locator('[data-hex-id]').all()).map(box));
    expect(tiles.filter(tile => overlap(at, tile)).length).toBeLessThan(tiles.length / 2);
  }).toPass({ timeout: 10_000 });
});

test('on a phone on its side every button of the table menu can be reached', async ({ browser }) => {
  const { page } = await sharedSandbox(browser, { width: 844, height: 390 });
  await page.getByRole('button', { name: 'Table menu' }).click();
  for (const button of await page.locator('.table-menu button').all()) await button.click({ trial: true, timeout: 2_000 });
  const menu = await box(page.locator('.table-menu'));
  expect(menu.y + menu.height).toBeLessThanOrEqual(390);
  for (const button of await page.locator('.hud-menu').all()) expect(overlap(menu, await box(button))).toBe(false);
  await page.keyboard.press('Escape');
});

test('on small screens the hint about whom to rob covers no islet and no button', async ({ browser }) => {
  const { page, ids } = await sharedSandbox(browser);
  const state = SCENES.find(scene => scene.name === 'cities-knights-ship')!.build(ids);
  state.phase = 'robber'; ck(state).attacked = true;
  const hex = Object.values(state.board.hexes).find(hex => hex.id !== state.board.robber
    && state.players.slice(1).filter(player => [...player.settlements, ...player.cities].some(at => hex.vertices.includes(at))).length > 1)!;
  for (const [width, height] of [[390, 844], [844, 390], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await loadState(page, state, `whom to rob, ${width} wide`);
    await page.locator(`[data-hex-id="${hex.id}"] [data-legal-placement="robber"]`).click();
    await page.getByRole('button', { name: 'Confirm robber' }).click();
    const hint = page.getByRole('status').filter({ hasText: 'Click a glowing islet to rob' });
    await expect(async () => {
      const at = await box(hint);
      for (const other of await page.locator('.islet, .islet-bank, .hud-menu, .board-zoom, .dice-display').all()) expect(overlap(at, await box(other))).toBe(false);
    }).toPass({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Pick another hex' }).click();
    await expect(hint).toHaveCount(0);
  }
});
