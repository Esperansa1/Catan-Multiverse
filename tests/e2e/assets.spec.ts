import { readdirSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { CK_RULES, TRACKS, ck, type GameState } from '@hex/rules';
import { SCENES } from './asset-scenes';

/** Loads a set game state per scene and saves a picture of it, so new art can be judged on a real table. */
const OUT = 'asset-screenshots';
const ART = 'assets/exp';
const SEATS = ['red', 'green', 'orange', 'blue', 'purple', 'teal'];
const SEAT_SUFFIX = new RegExp(`_(${[...SEATS, 'grey'].join('|')})$`);
const MAX_PLAYERS = 6;
const names = readdirSync(ART).map(file => file.replace(/\.svg$/, ''));
const seen = new Set<string>();

// One worker, in order: the last test reads what the scenes showed.
test.describe.configure({ mode: 'serial' });

/** One sandbox table shared by every scene: loading a state replaces the whole game. */
let page: Page;
let owner: string;
const crashes: string[] = [];
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1.5 });
  page.on('pageerror', error => crashes.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('svg.board')).toBeVisible();
  owner = (await page.locator('.player-line').first().getAttribute('data-player-hand'))!;
});
test.afterAll(() => page.close());

const IDS = () => Array.from({ length: MAX_PLAYERS }, (_, i) => i ? `${owner}:demo:${i - 1}` : owner);
/** Puts a state on the table; the event text tells it from the one before. */
async function load(state: GameState, name: string) {
  state.lastEvent = `Asset scene: ${name}`;
  await page.evaluate(loaded => (window as unknown as { hexSend: (m: object) => void }).hexSend({ type: 'e2eState', state: loaded }), state);
  await expect(page.locator('.event-scroll p'), 'the server loads the state (needs HEX_E2E_HOOKS=1)').toHaveText(state.lastEvent);
}
// A picture that is open in a viewer or syncing can be locked for a moment, so saving retries.
const picture = (name: string) => expect(async () => { await page.screenshot({ path: `${OUT}/${name}.png` }); }).toPass({ timeout: 15_000 });

for (const scene of SCENES) test(`scene: ${scene.name}`, async () => {
  await load(scene.build(IDS()), scene.name);
  // Every image, including those inside the board SVG, is fetched before the picture is taken.
  await page.evaluate(() => Promise.all([...document.querySelectorAll('img, svg.board image')].map(node => {
    const image = new Image(); image.src = node.getAttribute('href') ?? node.getAttribute('src')!; return image.decode();
  })));
  await page.locator('svg.board').evaluate(board => Promise.all(board.getAnimations({ subtree: true }).map(a => a.finished.catch(() => null))));
  await picture(scene.name);
  // A click on the middle of every spot with a menu reaches that spot: no piece, tile or neighbouring spot covers it.
  const covered = await page.locator('[data-anchor]').evaluateAll(nodes => nodes.flatMap(node => {
    const box = node.getBoundingClientRect(); const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit?.closest('[data-anchor]') === node ? [] : [`${node.getAttribute('data-anchor')} (${node.getAttribute('data-commands')}) under ${hit?.outerHTML.slice(0, 120)}`];
  }));
  expect(covered, 'spots that cannot be clicked').toEqual([]);
  await expect(async () => { await page.locator('svg.board').screenshot({ path: `${OUT}/${scene.name}-board.png` }); }).toPass({ timeout: 15_000 });

  // Panels scroll, so an image counts as shown once it is laid out and scrolled into view.
  const shown = await page.locator('svg.board image, img').evaluateAll(nodes => nodes.filter(node => {
    node.scrollIntoView({ block: 'nearest' }); const box = node.getBoundingClientRect();
    return node.checkVisibility() && box.width > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
  }).map(node => node.getAttribute('href') ?? node.getAttribute('src') ?? ''));
  const art = shown.filter(url => url.startsWith('/exp/')).map(url => url.slice('/exp/'.length).replace(/\.svg$/, ''));
  // Chrome draws nothing for an SVG `<image>` under half a unit wide unless it is stretched to fit (see BoardImage).
  const tooSmall = await page.locator('svg.board image:not([preserveAspectRatio="none"])').evaluateAll(nodes =>
    nodes.filter(node => Number(node.getAttribute('width')) < .5).map(node => node.getAttribute('href')));
  expect(tooSmall, 'images too small for Chrome to draw').toEqual([]);
  expect(art.filter(name => !names.includes(name)), 'images with no file').toEqual([]);
  expect(crashes, 'client errors').toEqual([]);
  art.forEach(name => seen.add(name));
});

const citiesKnights = () => SCENES.find(scene => scene.name === 'cities-knights-trade')!.build(IDS().slice(0, 4));
const menu = () => page.getByRole('dialog', { name: 'Choose an action' });

test('clicking a knight, a city or a progress card offers its options', async () => {
  const state = citiesKnights(); const knights = ck(state).knights;
  const [ready, resting] = Object.keys(knights).filter(v => knights[v]!.owner === owner); knights[resting!]!.active = false;
  await load(state, 'menus');
  await page.locator(`[data-anchor="${ready}"]`).click();
  await expect(menu().getByRole('button')).toHaveText([/Activate.*Already active/, /Promote/, /Move/, /Displace a knight/, /Chase the robber/]);
  await expect(menu().getByRole('button', { name: 'Activate' })).toBeDisabled();
  await picture('click-knight');
  await page.keyboard.press('Escape');
  await page.locator(`[data-anchor="${state.players[0]!.cities[0]}"]`).click();
  await expect(menu().getByRole('button')).toHaveText([/City wall/, /Trade level 5/, /Politics level 3/, /Science level 2/]);
  await picture('click-city');
  await menu().getByRole('button', { name: 'Science level 2' }).click();
  await expect(page.getByLabel(/^Ada.*: Science level 2$/)).toBeVisible();
  await expect(page.locator('[data-climb-news]'), 'an ordinary level makes no fuss').toHaveCount(0);
  await page.locator(`[data-anchor="${resting}"]`).click();
  await menu().getByRole('button', { name: 'Activate' }).click();
  await page.locator(`[data-anchor="${resting}"]`).click();
  await expect(menu().getByRole('button', { name: 'Move' })).toHaveText(/Ready next turn/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Merchant' }).click();
  await menu().getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('[data-legal-placement="action"][data-command="playProgress"]').first()).toBeVisible();
  await picture('click-progress-card');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-legal-placement="action"]')).toHaveCount(0);
});

test('the barbarians land, then a tied defender picks one of three cards', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const before = citiesKnights(); ck(before).ship = 6;
  await load(before, 'before the landing');
  await expect(page.locator('[data-voyage-step="6"]')).toBeVisible();
  // The rules land the ship and send it back within one roll; the table still shows the whole landing.
  const after = structuredClone(before); const state = ck(after);
  Object.assign(state, { ship: 0, attacked: true, lastAttack: { number: 1, barbarians: 4, knights: 15 } }); for (const k of Object.values(state.knights)) k.active = false;
  after.pending = [{ id: 1, kind: 'ckDraw', player: owner }];
  await load(after, 'the landing');
  await expect(page.locator('[data-voyage-step="7"]')).toBeVisible();
  await expect(page.getByText('The knights held!')).toBeVisible();
  await page.waitForTimeout(700); // mid-fight
  await picture('barbarians-landing');
  const choice = page.getByRole('dialog', { name: 'Choose a progress card' });
  await expect(page.locator('[data-voyage-step="0"]')).toBeVisible();
  await expect(choice.getByRole('button')).toHaveText([/Trade.*left/, /Politics.*left/, /Science.*left/]);
  for (const src of await choice.locator('img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!))) seen.add(src.replace(/^\/exp\/|\.svg$/g, ''));
  await page.waitForTimeout(900); // the cards are dealt
  await picture('choose-progress-card');
  const cards = await page.locator('.module-cards button').count();
  await choice.getByRole('button', { name: 'Politics' }).click();
  await expect(choice).toHaveCount(0);
  await expect.poll(async () => await page.locator('.module-cards button').count() > cards || /victory point/.test(await page.locator('.event-scroll').innerText())).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('improving a city moves its marker one stone and tells what the level is worth', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const state = citiesKnights(); state.players[0]!.hand.coin = 5;
  await load(state, 'before the climb');
  const marker = page.locator(`[data-climber="politics:${owner}"]`); const news = page.locator('[data-climb-news]');
  await expect(marker).toHaveAttribute('data-level', '2');
  await expect(news, 'a loaded game celebrates nothing').toHaveCount(0);
  // The ring round a city never stops turning, so the click does not wait for it to hold still.
  const openCity = () => page.locator(`[data-anchor="${state.players[0]!.cities[0]}"]`).click({ force: true });
  const from = (await marker.boundingBox())!;
  await openCity();
  await menu().getByRole('button', { name: 'Politics level 3' }).click();
  await expect(marker).toHaveAttribute('data-level', '3');
  await page.waitForTimeout(350); await picture('climb-1-on-the-way');
  // Other news from the server arrives in the middle of it.
  await openCity();
  await menu().getByRole('button', { name: 'City wall' }).click();
  await expect(page.locator('svg.board image[href="/exp/wall_red.svg"]')).toHaveCount(1);
  await expect(news).toContainText('Politics level 3'); await expect(news).toContainText('Knights can be promoted');
  await page.waitForTimeout(500); await picture('climb-2-arrived');
  expect((await marker.boundingBox())!.x).toBeGreaterThan(from.x);
  await expect(news).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Each row's level 3 has its own sentence; all of them fit the banner.
  for (const track of TRACKS) {
    const next = citiesKnights(); ck(next).tracks[owner]![track] = 2; next.players[0]!.hand[CK_RULES.trackCommodity[track]] = 5;
    await load(next, `${track} before level 3`); await openCity();
    await menu().getByRole('button', { name: new RegExp(`${track} level 3`, 'i') }).click();
    await expect(news).toContainText(new RegExp(`${track} level 3`, 'i'));
    await news.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    const [frame, line] = [(await news.locator('rect').boundingBox())!, (await news.locator('.climb-reward').boundingBox())!];
    expect(line.x + line.width, `${track} news fits`).toBeLessThan(frame.x + frame.width);
    await picture(`climb-${track}`);
  }
});

test('ships, the lake and gold offer their options where they are', async () => {
  const seafarers = SCENES.find(scene => scene.name === 'seafarers-fog-islands')!.build(IDS().slice(0, 4));
  await load(seafarers, 'ship menu');
  await page.locator('[data-anchor][data-commands*="moveShip"]').first().click();
  await expect(menu().getByRole('button', { name: 'Move ship' })).toBeEnabled();
  await picture('click-ship');
  await menu().getByRole('button', { name: 'Move ship' }).click();
  await expect(page.locator('[data-legal-placement="action"][data-command="moveShip"]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await load(SCENES.find(scene => scene.name === 'fishermen')!.build(IDS().slice(0, 4)), 'lake menu');
  await page.locator('[data-anchor][data-commands*="fish"]').first().click();
  await expect(menu().getByRole('button').first()).toBeVisible();
  // Tall art, such as the road, stays inside its option.
  for (const option of await menu().getByRole('button').all()) for (const icon of await option.locator('img').all()) {
    const [outer, inner] = [(await option.boundingBox())!, (await icon.boundingBox())!];
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
  await picture('click-lake');
  await page.keyboard.press('Escape');

  await load(SCENES.find(scene => scene.name === 'explorers-pirates')!.build(IDS().slice(0, 4)), 'explorer menu');
  await page.locator('[data-anchor^="ship:"]').first().click();
  await expect(menu().getByRole('button')).toHaveText([/^Move/, /Found a settlement/, /Load settler/, /Load crew/, /Crew onto the lair/, /Load spice/, /Load fish/, /Deliver to the Council/]);
  await picture('click-explorer-ship');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Trade/ }).first().click();
  await expect(page.locator('.trade-extra').first()).toBeVisible();
  await expect(page.locator('.trade-panel-actions')).toBeInViewport({ ratio: 1 });
  const lastGoldRow = (await page.locator('.trade-extra').last().boundingBox())!;
  expect(lastGoldRow.y + lastGoldRow.height, 'the gold rows are not behind the buttons').toBeLessThanOrEqual((await page.locator('.trade-panel-actions').boundingBox())!.y);
  await picture('trade-gold');
  await page.keyboard.press('Escape');
});

test('the barbarian route fits a six-player island and a narrow window', async () => {
  const size = page.viewportSize()!;
  for (const [name, from, width, height] of [['voyage-six-players', 'cities-knights-ship', 1600, 1000], ['voyage-narrow', 'cities-knights-trade', 900, 700], ['voyage-phone', 'cities-knights-trade', 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await load(SCENES.find(scene => scene.name === from)!.build(IDS()), name);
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
    await picture(name);
  }
  await page.setViewportSize(size);
});

test('together the pictures show every asset and every seat colour', () => {
  const kind = (name: string) => name.replace(SEAT_SUFFIX, '');
  const kinds = new Set([...seen].map(kind));
  expect([...new Set(names.map(kind))].filter(name => !kinds.has(name)), 'assets no picture shows').toEqual([]);
  expect(SEATS.filter(seat => ![...seen].some(name => name.endsWith(`_${seat}`))), 'seat colours no picture shows').toEqual([]);
});
