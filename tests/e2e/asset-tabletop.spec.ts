import { test, expect, type Browser, type Page } from '@playwright/test';
import { PLAYER_SKINS, type CkState } from '@hex/rules';
import { createSandboxGame } from '../../apps/server/src/sandbox';
import { PICTURES, PIXELS, SCENES, coveredSpots, picture } from './asset-scenes';
import { loadState, place, sandboxSeats, tap } from './lobby';

/** The 3D table: the same game as the flat board, drawn by WebGL, with the flat board lying on it to take the clicks. */
test.describe.configure({ mode: 'default' });
let browser: Browser, page: Page, ids: string[];
const crashes: string[] = [];
test.beforeAll(async ({ playwright }) => {
  // Its own browser: the shared one loads no images. A computer without a graphics card has to draw WebGL in software, which is slow and coarse, so pictures use the card.
  browser = await playwright.chromium.launch({ args: PICTURES ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: PIXELS });
  // Drawing in software took more CPU than all the other tests together, and only the pictures need every pixel.
  if (!PICTURES) await page.addInitScript(() => Object.defineProperty(window, 'devicePixelRatio', { get: () => .1 }));
  page.on('pageerror', error => crashes.push(error.message));
  ids = await sandboxSeats(page);
  // On a page nobody sees, nothing holds the drawing back: without a graphics card frames pile up, and a new size or leaving 3D waits for them all.
  await page.addStyleTag({ content: 'html body { opacity: 1 !important; }' });
});
test.afterAll(() => browser.close());
test.afterEach(() => expect(crashes, 'client errors').toEqual([]));

const table = () => page.locator('.tabletop[data-ready]');
const show3D = async () => { if (!await table().count()) await page.getByRole('button', { name: 'Show the 3D table' }).click(); await expect(table()).toBeVisible(); };
const deal = () => loadState(page, createSandboxGame({ id: ids[0]!, name: 'Ada' }, 'classic', 1), `a new table ${Math.random()}`);
const roads = () => page.locator('[data-road-piece]');
/** Turns and tilts the table, as a drag with the right button does. */
const walk = async (dx: number, dy: number) => {
  await page.mouse.move(800, 450); await page.mouse.down({ button: 'right' });
  await page.mouse.move(800 + dx, 450 + dy, { steps: 4 }); await page.mouse.up({ button: 'right' });
};

test('a game goes on from the flat board to the 3D table and back', async () => {
  await deal();
  await show3D();
  await picture(page, '3d-setup', 1500);
  const start = await roads().count();
  await page.getByTitle('Road (R)').click();
  await picture(page, '3d-roads', 800);
  await place(page, 'road');
  await expect(roads()).toHaveCount(start + 1);

  // From another side of the table the spots are still where they are clicked.
  const lies = () => page.locator('.tabletop-plane').evaluate(plane => (plane as HTMLElement).style.transform), before = await lies();
  await walk(260, 60);
  expect(await lies()).not.toBe(before);
  if (!await page.locator('[data-legal-placement="road"]').count()) await page.getByTitle('Road (R)').click();
  await picture(page, '3d-turned', 800);
  await place(page, 'road');
  await expect(roads()).toHaveCount(start + 2);

  // The spots of a road being placed are there on the flat board too, and its key brings the 3D table back.
  if (!await page.locator('[data-legal-placement="road"]').count()) await page.getByTitle('Road (R)').click();
  const spots = await page.locator('[data-legal-placement="road"]').count();
  await page.getByRole('button', { name: 'Show the flat board' }).click();
  await expect(page.locator('.tabletop')).toHaveCount(0);
  await expect(page.locator('[data-legal-placement="road"]')).toHaveCount(spots);
  await place(page, 'road');
  await expect(roads()).toHaveCount(start + 3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('3');
  await expect(table()).toBeVisible();
  await expect(roads()).toHaveCount(start + 3);
});

/** Clicks a piece well above the spot at its foot, where only the 3D table knows what stands there. */
const clickBody = async (spot: string, height: number) => {
  const at = await page.locator(`.tabletop-plane ${spot}`).first().evaluate((node, height) => {
    const box = node.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2 - height;
    const over = document.elementFromPoint(x, y)!;
    return { x, y, flat: over.matches('.tabletop canvas, .tabletop-plane svg.board') ? '' : over.outerHTML.slice(0, 200) };
  }, height);
  expect(at.flat, 'something flat lies there').toBe('');
  await page.mouse.click(at.x, at.y);
};
test('a click on the body of a tall piece is a click on its spot', async () => {
  await deal(); await show3D();
  await page.getByRole('button', { name: 'Reset board view' }).click();
  await walk(0, -70); // seen from low down, where a piece rises well above its spot
  await clickBody(`[data-vertex-id][data-owner-id="${ids[0]}"]`, 15);
  await expect(page.getByRole('dialog', { name: 'Place city' })).toBeVisible();
  await page.keyboard.press('Escape');
  await loadState(page, SCENES.find(scene => scene.name === 'cities-knights-science')!.build(ids), 'a knight to click');
  await page.waitForTimeout(600); // the pieces are put down
  await clickBody('[data-anchor][data-commands*="night"]', 24);
  await expect(page.locator('.choice-menu, .placement-menu, [role="dialog"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
});

test('the robber the host chose stands on the table, and the classic one when its model does not come', async () => {
  // Another robber lays the table anew, so each one starts from the flat board.
  const toFlat = () => page.getByRole('button', { name: 'Show the flat board' }).click();
  const failures: string[] = [], listen = (message: { type(): string; text(): string }) => { if (message.type() === 'error') failures.push(message.text()); };
  page.on('console', listen); await page.route('**/skins/robber/gnome.glb', route => route.abort());
  try {
    for (const [robber, fails] of [['ninja', false], ['gnome', true]] as const) {
      const state = createSandboxGame({ id: ids[0]!, name: 'Ada' }, 'classic', 1); state.settings.skins.robber = robber;
      if (await table().count()) await toFlat();
      const model = page.waitForRequest(`**/skins/robber/${robber}.glb`);
      await loadState(page, state, `the ${robber}`); await show3D(); await model;
      await picture(page, `3d-robber-${robber}`, 1500);
      expect(failures.length > 0, failures.join()).toBe(fails);
    }
    await toFlat();
  } finally { page.off('console', listen); await page.unroute('**/skins/robber/gnome.glb'); }
});

test('every look stands on both boards, each in its owner\'s colour', async () => {
  const failures: string[] = [], listen = (message: { type(): string; text(): string }) => { if (message.type() === 'error') failures.push(message.text()); }; page.on('console', listen);
  const toFlat = async () => { if (await table().count()) await page.getByRole('button', { name: 'Show the flat board' }).click(); };
  try {
    // Three tables of four players show the nine looks of a settlement, and with them all the others.
    for (const round of [0, 1, 2]) {
      const state = SCENES.find(scene => scene.name === 'seafarers-fog-islands')!.build(ids), look = <Id,>(all: readonly Id[], seat: number) => all[(round * 3 + seat) % all.length]!;
      state.players.forEach((player, seat) => {
        player.skins = { settlement: look(PLAYER_SKINS.settlement, seat), city: look(PLAYER_SKINS.city, seat), road: look(PLAYER_SKINS.road, seat), ship: look(PLAYER_SKINS.ship, seat), knight: 'classic' };
        player.cities.push(player.settlements.pop()!);
      });
      state.settings.skins = { robber: (['king', 'ghost', 'raccoon'] as const)[round]!, pirate: (['kraken', 'shark', 'serpent'] as const)[round]! };
      await toFlat(); await loadState(page, state, `looks ${round}`);
      const art = await page.locator('svg.board image').evaluateAll(all => all.map(node => node.getAttribute('href')!));
      for (const { skins, settlements, cities, roads, pieces } of state.players) for (const [kind, all] of [['settlement', settlements], ['city', cities], ['road', roads], ['ship', pieces.ships ?? []]] as const) if (all.length && skins[kind] !== 'classic') expect(art.some(href => href.startsWith(`/skins/${kind}/${skins[kind]}_`)), `${kind}: ${skins[kind]}`).toBe(true);
      await picture(page, `looks-${round + 1}`, 500);
      await show3D(); await picture(page, `3d-looks-${round + 1}`, 1500);
    }
    expect(failures).toEqual([]); await toFlat();
  } finally { page.off('console', listen); }
});

test('knights wear the look of their owner on both boards, at every level, awake or at rest', async () => {
  const failures: string[] = [], listen = (message: { type(): string; text(): string }) => { if (message.type() === 'error') failures.push(message.text()); }; page.on('console', listen);
  try {
    const state = SCENES.find(scene => scene.name === 'cities-knights-science')!.build(ids), { knights } = state.moduleState.citiesKnights as CkState;
    // The second player's knights rest, and the third keeps the classic ones.
    state.players.forEach((player, seat) => { player.skins.knight = seat === 2 ? 'classic' : 'elder'; });
    if (await table().count()) await page.getByRole('button', { name: 'Show the flat board' }).click();
    await loadState(page, state, 'knights in two looks');
    for (const [corner, { owner, level }] of Object.entries(knights)) {
      const classic = state.players.find(player => player.id === owner)!.skins.knight === 'classic';
      await expect(page.locator(`[data-knight="${corner}"] image`)).toHaveAttribute('href', new RegExp(classic ? `/knight_level${level}_` : `^/skins/knight/elder_level${level}_`));
    }
    await picture(page, 'knights-elder', 500); await show3D(); await picture(page, '3d-knights-elder', 1500);
    expect(failures).toEqual([]); await page.getByRole('button', { name: 'Show the flat board' }).click();
  } finally { page.off('console', listen); }
});

test('dice, cards, players and bank lie on the table, and only buttons on the screen', async () => {
  const state = createSandboxGame({ id: ids[0]!, name: 'Ada' }, 'classic', 1); state.phase = 'roll'; delete state.dice;
  await loadState(page, state, 'before the roll'); await show3D();
  await page.getByRole('button', { name: 'Reset board view' }).click();
  await expect(page.locator('.table-spot[data-player-hand]')).toHaveCount(state.players.length);
  await expect(page.locator('.table-spot[data-bank-resource]')).toHaveCount(5);
  await expect(page.locator('.board-camera svg, .hand-panel, .dice-display, .turn-prompt, .log-flag')).toHaveCount(0);
  await page.locator('.table-hand').getByRole('button', { name: 'Roll dice' }).click();
  await expect(page.locator('.table-hand').getByRole('button', { name: 'Dice result' })).toBeVisible();
  await deal();
  await page.locator('.table-hand [data-self-resource="grain"]').click();
  await expect(page.locator('.trade-spot')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('cards to discard are chosen on the table, put back and confirmed with buttons', async () => {
  const state = createSandboxGame({ id: ids[0]!, name: 'Ada' }, 'classic', 1);
  Object.assign(state, { phase: 'discard', dice: [3, 4], pending: [{ id: 'd', kind: 'discard', player: ids[0], count: 3 }] });
  await loadState(page, state, 'a discard'); await show3D();
  const card = page.locator('.table-hand [data-self-resource="brick"]'), confirm = page.getByRole('button', { name: 'Confirm discard' });
  await expect(page.locator('.phase-popover')).toHaveCount(0);
  await card.click();
  await expect(confirm).toHaveText('Discard1/3');
  await page.getByRole('button', { name: 'Put back' }).click();
  await expect(confirm).toHaveText('Discard0/3');
  await expect(confirm).toBeDisabled();
  for (let i = 0; i < 3; i++) await card.click();
  await confirm.click();
  await expect(confirm).toHaveCount(0);
});

test('on a phone nothing of the table is off the page or under a button, however it is held', async () => {
  // Between them every size, and the phone is turned on both tables.
  const pages = { 'cities-knights-ship': [[360, 640], [844, 390]], 'explorers-pirates': [[390, 844], [667, 375]] } as const, before = page.viewportSize()!;
  try {
    for (const [name, sizes] of Object.entries(pages)) {
      await loadState(page, SCENES.find(scene => scene.name === name)!.build(ids), name); await show3D();
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await expect(async () => {
          const wrong = await page.evaluate(() => {
            const boxes = (what: string) => [...document.querySelectorAll(what)].map(node => ({ node, box: node.getBoundingClientRect() })), buttons = boxes('.hud-top > *, .board-zoom, .dock-actions').filter(({ box }) => box.width);
            return boxes('.table-spot[data-player-hand], .table-spot[data-bank], .table-hand .table-spot').flatMap(({ node, box }) => {
              const said = node.getAttribute('aria-label') ?? node.querySelector('button')?.getAttribute('aria-label') ?? node.textContent;
              return [...box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight ? [`${said} is off the page`] : [],
                ...buttons.filter(({ box: b }) => Math.min(b.right, box.right) - Math.max(b.left, box.left) > 1 && Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top) > 1).map(({ node }) => `${said} is under ${node.className}`)]; });
          });
          expect(wrong, `${name}, ${width} x ${height}`).toEqual([]);
        }).toPass({ timeout: 20_000 });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 }); await deal(); await show3D();
    if (!await page.locator('[data-legal-placement="road"]').count()) await page.getByTitle('Road (R)').click();
    await place(page, 'road');
  } finally { await page.setViewportSize(before); }
});

test('a browser without 3D says so and keeps the flat board', async () => {
  const plain = await browser.newPage();
  await plain.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith('webgl') ? null : get.call(this, kind, ...rest); } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await sandboxSeats(plain);
  await plain.clock.install();
  await plain.getByRole('button', { name: 'Show the 3D table' }).click();
  await expect(plain.getByText('This browser cannot show the 3D table')).toBeVisible();
  await plain.clock.fastForward(6_000);
  await expect(plain.getByText('This browser cannot show the 3D table')).toHaveCount(0);
  await expect(plain.locator('.tabletop')).toHaveCount(0);
  await expect(plain.locator('.board-camera svg.board').first()).toBeVisible();
  await plain.close();
});

for (const scene of SCENES) test(`scene: ${scene.name}`, async () => {
  await loadState(page, scene.build(ids), scene.name);
  await show3D();
  await tap(page.getByRole('button', { name: 'Reset board view' }));
  await picture(page, `3d-${scene.name}`, 1500);
  // Chrome paints whatever lies over a moving part of a slanted drawing at an unreadable scale (tabletop.css).
  expect(await page.locator('.tabletop-plane').evaluate(plane => plane.getAnimations({ subtree: true }).map(motion => `${(motion as CSSAnimation).animationName ?? (motion as CSSTransition).transitionProperty} of ${((motion.effect as KeyframeEffect).target as Element).outerHTML.slice(0, 120)}`)), 'motion on the slanted board').toEqual([]);
  expect(await coveredSpots(page.locator('.tabletop-plane [data-anchor]')), 'spots that cannot be clicked').toEqual([]);
});
