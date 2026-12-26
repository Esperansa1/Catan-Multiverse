import { test, expect, type Browser, type Page } from '@playwright/test';
import { CK_RULES, TRACKS, ck } from '@hex/rules';
import { PIXELS, SCENES, picture } from './asset-scenes';
import { loadState, sandboxSeats, sharedSandbox, skipAnimations } from './lobby';

/** What a click on a piece, a city or a card offers, on a sandbox table with a prepared state. */
const viewport = { width: 1600, height: 1200 };
let ids: string[], owner: string;
const sit = (seats: string[]) => { ids = seats; owner = ids[0]!; };
const openTable = async (browser: Browser) => { const table = await sharedSandbox(browser, viewport); sit(table.ids); return table.page; };

const scene = (name: string, players = 4) => SCENES.find(scene => scene.name === name)!.build(ids.slice(0, players));
const citiesKnights = () => scene('cities-knights-trade');
const menuOf = (page: Page) => page.getByRole('dialog', { name: 'Choose an action' });

test('clicking a knight, a city or a progress card offers its options', async ({ browser }) => {
  const page = await openTable(browser);
  const state = citiesKnights(); const knights = ck(state).knights;
  const [ready, resting] = Object.keys(knights).filter(v => knights[v]!.owner === owner); knights[resting!]!.active = false;
  await loadState(page, state, 'menus');
  await page.locator(`[data-anchor="${ready}"]`).click();
  await expect(menuOf(page).getByRole('button')).toHaveText([/Activate.*Already active/, /Promote/, /Move/, /Displace a knight/, /Chase the robber/]);
  await expect(menuOf(page).getByRole('button', { name: 'Activate' })).toBeDisabled();
  await picture(page, 'click-knight');
  await page.keyboard.press('Escape');
  await page.locator(`[data-anchor="${state.players[0]!.cities[0]}"]`).click();
  await expect(menuOf(page).getByRole('button')).toHaveText([/City wall/, /Trade level 5/, /Politics level 3/, /Science level 2/]);
  await picture(page, 'click-city');
  await menuOf(page).getByRole('button', { name: 'Science level 2' }).click();
  await expect(page.getByLabel(/^Ada.*: Science level 2$/)).toBeVisible();
  await expect(page.locator('[data-climb-news]'), 'an ordinary level makes no fuss').toHaveCount(0);
  await page.locator(`[data-anchor="${resting}"]`).click();
  await menuOf(page).getByRole('button', { name: 'Activate' }).click();
  await page.locator(`[data-anchor="${resting}"]`).click();
  await expect(menuOf(page).getByRole('button', { name: 'Move' })).toHaveText(/Ready next turn/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Merchant' }).click();
  await menuOf(page).getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('[data-legal-placement="action"][data-command="playProgress"]').first()).toBeVisible();
  await picture(page, 'click-progress-card');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-legal-placement="action"]')).toHaveCount(0);
});

test('improving a city moves its marker one stone and tells what the level is worth', async ({ browser }) => {
  // A table of its own, because it takes over the page's clock.
  const page = await browser.newPage({ viewport, deviceScaleFactor: PIXELS });
  sit(await sandboxSeats(page));
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const state = citiesKnights(); state.players[0]!.hand.coin = 5;
  await loadState(page, state, 'before the climb');
  const marker = page.locator(`[data-climber="politics:${owner}"]`); const news = page.locator('[data-climb-news]');
  await expect(marker).toHaveAttribute('data-level', '2');
  await expect(news, 'a loaded game celebrates nothing').toHaveCount(0);
  // The ring round a city never stops turning, so the click does not wait for it to hold still.
  const openCity = () => page.locator(`[data-anchor="${state.players[0]!.cities[0]}"]`).click({ force: true });
  const from = (await marker.boundingBox())!;
  await openCity();
  await menuOf(page).getByRole('button', { name: 'Politics level 3' }).click();
  await expect(marker).toHaveAttribute('data-level', '3');
  await picture(page, 'climb-1-on-the-way', 350);
  // Other news from the server arrives in the middle of it.
  await openCity();
  await menuOf(page).getByRole('button', { name: 'City wall' }).click();
  await expect(page.locator('svg.board image[href="/exp/wall_red.svg"]')).toHaveCount(1);
  await expect(news).toContainText('Politics level 3'); await expect(news).toContainText('Knights can be promoted');
  await picture(page, 'climb-2-arrived', 500);
  await expect.poll(async () => (await marker.boundingBox())!.x).toBeGreaterThan(from.x);
  await page.clock.fastForward(5_000);
  await expect(news).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Each row's level 3 has its own sentence; all of them fit the banner.
  for (const track of TRACKS) {
    const next = citiesKnights(); ck(next).tracks[owner]![track] = 2; next.players[0]!.hand[CK_RULES.trackCommodity[track]] = 5;
    await loadState(page, next, `${track} before level 3`); await openCity();
    await menuOf(page).getByRole('button', { name: new RegExp(`${track} level 3`, 'i') }).click();
    await expect(news).toContainText(new RegExp(`${track} level 3`, 'i'));
    await skipAnimations(page);
    const [frame, line] = [(await news.locator('rect').boundingBox())!, (await news.locator('.climb-reward').boundingBox())!];
    expect(line.x + line.width, `${track} news fits`).toBeLessThan(frame.x + frame.width);
    await picture(page, `climb-${track}`);
  }
  await page.close();
});

test('ships, the lake and gold offer their options where they are', async ({ browser }) => {
  const page = await openTable(browser);
  const seafarers = scene('seafarers-fog-islands');
  await loadState(page, seafarers, 'ship menu');
  await page.locator('[data-anchor][data-commands*="moveShip"]').first().click();
  await expect(menuOf(page).getByRole('button', { name: 'Move ship' })).toBeEnabled();
  await picture(page, 'click-ship');
  await menuOf(page).getByRole('button', { name: 'Move ship' }).click();
  await expect(page.locator('[data-legal-placement="action"][data-command="moveShip"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await loadState(page, scene('fishermen'), 'lake menu');
  await page.locator('[data-anchor][data-commands*="fish"]').first().click();
  await expect(menuOf(page).getByRole('button').first()).toBeVisible();
  // Tall art, such as the road, stays inside its option.
  for (const option of await menuOf(page).getByRole('button').all()) for (const icon of await option.locator('img').all()) {
    const [outer, inner] = [(await option.boundingBox())!, (await icon.boundingBox())!];
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
  await picture(page, 'click-lake');
  await page.keyboard.press('Escape');

  await loadState(page, scene('explorers-pirates'), 'explorer menu');
  await page.locator('[data-anchor^="ship:"]').first().click();
  await expect(menuOf(page).getByRole('button')).toHaveText([/^Move/, /Found a settlement/, /Load settler/, /Load crew/, /Crew onto the lair/, /Load spice/, /Load fish/, /Deliver to the Council/]);
  await picture(page, 'click-explorer-ship');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Trade/ }).first().click();
  await expect(page.locator('.trade-extra').first()).toBeVisible();
  await expect(page.locator('.trade-panel-actions')).toBeInViewport({ ratio: 1 });
  await expect(async () => {
    const [row, buttons] = [(await page.locator('.trade-extra').last().boundingBox())!, (await page.locator('.trade-panel-actions').boundingBox())!];
    expect(row.y + row.height, 'the gold rows are not behind the buttons').toBeLessThanOrEqual(buttons.y);
  }).toPass({ timeout: 5_000 });
  await picture(page, 'trade-gold');
  await page.keyboard.press('Escape');
});

test('the barbarian route fits a six-player island and a narrow window', async ({ browser }) => {
  const page = await openTable(browser);
  for (const [name, from, width, height] of [['voyage-six-players', 'cities-knights-ship', 1600, 1000], ['voyage-narrow', 'cities-knights-trade', 900, 700], ['voyage-phone', 'cities-knights-trade', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await loadState(page, scene(from, 6), name);
    // The board eases into a new window size, so the check waits for it to settle.
    await expect(async () => {
      const stage = (await page.locator('.board-stage').boundingBox())!;
      const boxes = await page.locator('.voyage-ship, .voyage-sign').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      expect(boxes).toHaveLength(2);
      // The stones lie clear of the dice, the sign, the defenders and the harbours.
      const hits = await page.evaluate(() => { const box = (q: string) => [...document.querySelectorAll(q)].map(n => n.getBoundingClientRect());
        return box('[data-track]').flatMap(a => box('.dice-display, .voyage-sign, .voyage-points, [data-harbor], .board-zoom').filter(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length; });
      expect(hits, 'things the stones overlap').toBe(0);
      boxes.push(...await page.locator('[data-track]').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON())));
      for (const box of boxes) { expect(box.top).toBeGreaterThanOrEqual(stage.y); expect(box.left).toBeGreaterThanOrEqual(stage.x); expect(box.right).toBeLessThanOrEqual(stage.x + stage.width); }
    }).toPass({ timeout: 5000 });
    await picture(page, name);
  }
});
