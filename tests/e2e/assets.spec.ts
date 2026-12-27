import { readdirSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { ck } from '@hex/rules';
import { PIXELS, SCENES, picture } from './asset-scenes';
import { loadState, sandboxSeats, skipAnimations } from './lobby';

/** Loads a set game state per scene and checks its art; `npm run test:pictures` also saves a picture of each. */
const ART = 'assets/exp';
const SEATS = ['red', 'green', 'orange', 'blue', 'purple', 'teal'];
const SEAT_SUFFIX = new RegExp(`_(${[...SEATS, 'grey'].join('|')})$`);
const names = readdirSync(ART).map(file => file.replace(/\.svg$/, ''));
const seen = new Set<string>();

// One worker, in order: the last test reads what the scenes showed.
test.describe.configure({ mode: 'serial' });

/** One sandbox table shared by every scene: loading a state replaces the whole game. */
let browser: Browser;
let page: Page;
let ids: string[];
const crashes: string[] = [];
test.beforeAll(async ({ playwright }) => {
  // Its own browser, because the shared one loads no images.
  browser = await playwright.chromium.launch({ args: [] });
  page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: PIXELS });
  page.on('pageerror', error => crashes.push(error.message));
  ids = await sandboxSeats(page);
});
test.afterAll(() => browser.close());

for (const scene of SCENES) test(`scene: ${scene.name}`, async () => {
  await loadState(page, scene.build(ids), scene.name);
  // Every image, including those inside the board SVG, is fetched before the picture is taken.
  await page.evaluate(() => Promise.all([...document.querySelectorAll('img, svg.board image')].map(node => {
    const image = new Image(); image.src = node.getAttribute('href') ?? node.getAttribute('src')!; return image.decode();
  })));
  await page.locator('svg.board').evaluate(board => Promise.all(board.getAnimations({ subtree: true }).map(a => a.finished.catch(() => null))));
  await picture(page, scene.name);
  // A click on the middle of every spot with a menu reaches that spot: no piece, tile or neighbouring spot covers it.
  const covered = await page.locator('[data-anchor]').evaluateAll(nodes => nodes.flatMap(node => {
    const box = node.getBoundingClientRect(); const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit?.closest('[data-anchor]') === node ? [] : [`${node.getAttribute('data-anchor')} (${node.getAttribute('data-commands')}) under ${hit?.outerHTML.slice(0, 120)}`];
  }));
  expect(covered, 'spots that cannot be clicked').toEqual([]);
  await picture(page.locator('svg.board'), `${scene.name}-board`);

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

test('the barbarians land, then a tied defender picks one of three cards', async () => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const before = SCENES.find(scene => scene.name === 'cities-knights-trade')!.build(ids); ck(before).ship = 6;
  await loadState(page, before, 'before the landing');
  await expect(page.locator('[data-voyage-step="6"]')).toBeVisible();
  // The rules land the ship and send it back within one roll; the table still shows the whole landing.
  const after = structuredClone(before); const state = ck(after);
  Object.assign(state, { ship: 0, attacked: true, lastAttack: { number: 1, barbarians: 4, knights: 15 } }); for (const k of Object.values(state.knights)) k.active = false;
  after.pending = [{ id: 1, kind: 'ckDraw', player: ids[0]! }];
  await loadState(page, after, 'the landing');
  await expect(page.locator('[data-voyage-step="7"]')).toBeVisible();
  await page.clock.fastForward(1_000); // the last stretch to the coast
  await expect(page.getByText('The knights held!')).toBeVisible();
  await picture(page, 'barbarians-landing', 700); // mid-fight
  await page.clock.fastForward(5_000);
  const choice = page.getByRole('dialog', { name: 'Choose a progress card' });
  await expect(page.locator('[data-voyage-step="0"]')).toBeVisible();
  await skipAnimations(page); // the cards wait for the fight to end
  await expect(choice.getByRole('button')).toHaveText([/Trade.*left/, /Politics.*left/, /Science.*left/]);
  for (const src of await choice.locator('img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src')!))) seen.add(src.replace(/^\/exp\/|\.svg$/g, ''));
  await picture(page, 'choose-progress-card', 900); // the cards are dealt
  const cards = await page.locator('.module-cards button').count();
  await choice.getByRole('button', { name: 'Politics' }).click();
  await expect(choice).toHaveCount(0);
  await expect.poll(async () => await page.locator('.module-cards button').count() > cards || /victory point/.test(await page.locator('.last-event').textContent() ?? '')).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('together the pictures show every asset and every seat colour', () => {
  const kind = (name: string) => name.replace(SEAT_SUFFIX, '');
  const kinds = new Set([...seen].map(kind));
  expect([...new Set(names.map(kind))].filter(name => !kinds.has(name)), 'assets no picture shows').toEqual([]);
  expect(SEATS.filter(seat => ![...seen].some(name => name.endsWith(`_${seat}`))), 'seat colours no picture shows').toEqual([]);
});
