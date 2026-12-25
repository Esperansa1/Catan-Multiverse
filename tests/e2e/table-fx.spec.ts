import { test, expect, type Page } from '@playwright/test';

/** Image sources of the flying cards currently on screen; sprites stay until their flight time ends, even with reduced motion. */
const flights = (page: Page) => page.$$eval('.resource-flight img', images => images.map(image => image.getAttribute('src')));
const animation = (page: Page, selector: string) =>
  page.$$eval(selector, elements => [...new Set(elements.map(element => getComputedStyle(element).animationName))]);
const hand = (page: Page) => page.$$eval('[data-self-resource]', elements =>
  Object.fromEntries(elements.map(element => [(element as HTMLElement).dataset.selfResource!, Number(element.querySelector('strong')!.textContent)])));
/** Which of the legal settlement spots touch a hex that yields cards; terrain is random, and a desert corner starts with none. */
const yieldingSpots = async (page: Page) => {
  const spots = page.locator('[data-legal-placement="settlement"]');
  await expect(spots.first()).toBeVisible();
  return spots.evaluateAll(circles => {
    const read = (element: Element, name: string) => Number(element.getAttribute(name));
    const centres = [...document.querySelectorAll('svg.board image[href*="tile_"]:not([href*="desert"])')].map(tile =>
      ({ x: read(tile, 'x') + read(tile, 'width') / 2, y: read(tile, 'y') + read(tile, 'height') / 2 }));
    // Hexes have side 1, so a corner is 1 from the centre of each hex it touches and at least 2 from any other.
    return circles.flatMap((circle, index) =>
      centres.some(({ x, y }) => Math.hypot(read(circle, 'cx') - x, read(circle, 'cy') - y) < 1.5) ? [index] : []);
  });
};
const label = (card: string) => card[0]!.toUpperCase() + card.slice(1);

test('table interactions: ghosts, selection pause, double-click, shortcuts, sound settings, bank flight, knight check', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('.hud-location small')).toHaveText('SANDBOX MAP');

  // Sound files are the bundled Kenney recordings.
  for (const file of ['dice-roll', 'knock-settlement', 'knock-city', 'card-land']) {
    const response = await page.request.get(`/sounds/${file}.ogg`);
    expect(response.status(), file).toBe(200);
    expect(response.headers()['content-type'], file).toContain('audio/ogg');
  }

  // No status box or footer on the board; the stage is sea tiles.
  await expect(page.locator('.status-box, .board-footer')).toHaveCount(0);
  expect(await page.$eval('.board-stage', element => getComputedStyle(element).backgroundImage)).toContain('texture_sea.svg');

  // R selects road mode; empty spots bob; hovering one shows a single ghost piece.
  await page.keyboard.press('r');
  await expect(page.locator('.command-button.selected')).toContainText('Road');
  const roadSpots = page.locator('[data-legal-placement="road"]');
  await expect(roadSpots.first()).toBeVisible();
  expect(await animation(page, '.placement-marker')).toEqual(['marker-bob']);
  await roadSpots.first().hover({ force: true });
  await expect(page.locator('.placement-ghost')).toHaveCount(1);

  // Selecting a spot pauses every bob until the selection is cancelled.
  await roadSpots.first().click({ force: true });
  await expect(page.locator('svg.board')).toHaveClass(/board-has-selection/);
  expect(await animation(page, '.placement-marker')).toEqual(['none']);
  await page.keyboard.press('Escape');
  await expect(page.locator('svg.board')).not.toHaveClass(/board-has-selection/);

  // Double-clicking a legal spot places the road with no confirm step.
  if (!(await roadSpots.count())) await page.keyboard.press('r');
  const roads = await page.locator('.board-road').count();
  await roadSpots.nth(1).dblclick({ force: true });
  await expect(page.locator('.board-road')).toHaveCount(roads + 1);

  // Upgradable settlements bob as pieces, not as circles.
  await page.keyboard.press('c');
  await expect(page.locator('[data-legal-placement="city"]').first()).toBeVisible();
  await expect(page.locator('.placement-marker-piece[data-legal-placement="city"]').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // The guide lists every shortcut as keycaps, including mute.
  await page.keyboard.press('h');
  const guide = page.locator('.guide-panel');
  await expect(guide).toBeVisible();
  for (const key of ['Space', 'E', 'T', 'D', 'R', 'S', 'C', 'Enter', 'Esc', 'M', 'V', 'H']) await expect(guide.locator('kbd', { hasText: new RegExp(`^${key}$`) }).first()).toBeVisible();
  await page.keyboard.press('Escape');

  // Mute button, V shortcut and the volume slider persist between visits.
  await page.getByRole('button', { name: 'Mute sound' }).click();
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:sound'))).toBe('off');
  await page.keyboard.press('v');
  await expect(page.getByRole('button', { name: 'Mute sound' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:sound'))).toBe('on');
  await page.keyboard.press('m');
  const menu = page.getByRole('dialog', { name: 'Table menu' });
  await menu.getByLabel('Volume').fill('40');
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:volume'))).toBe('0.4');
  await page.goto('/');
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await expect(page.locator('.hud-location small')).toHaveText('SANDBOX MAP');
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await expect(menu.getByLabel('Volume')).toHaveValue('40');
  await menu.getByRole('button', { name: 'Close table menu' }).click();

  // A bank trade flies the bought card from its bank slot.
  if (await page.locator('.dice-rollable').count()) { await page.keyboard.press(' '); await page.waitForTimeout(1200); }
  const before = await hand(page);
  const give = Object.keys(before).find(card => before[card]! >= 4)!;
  const receive = Object.keys(before).find(card => card !== give)!;
  await page.keyboard.press('t');
  const trade = page.getByRole('dialog', { name: 'Trade' });
  for (let i = 0; i < 4; i++) await trade.getByLabel(`Give ${label(give)}`, { exact: true }).click();
  await trade.getByLabel(`Receive ${label(receive)}`, { exact: true }).click();
  await trade.getByRole('button', { name: 'Trade with bank' }).click();
  await expect.poll(() => flights(page)).toContain(`/card_${receive}.svg`);

  // Buying a card flies its face into the hand; a Knight asks before any robber spot appears.
  const knight = page.locator('.development-cards button[title="Knight"]:not([disabled])').first();
  for (let attempt = 0; attempt < 12 && !(await knight.count()); attempt++) {
    await page.keyboard.press('m');
    await menu.getByRole('button', { name: 'Refill resources' }).click();
    await menu.getByRole('button', { name: 'Close table menu' }).click();
    await page.keyboard.press('d');
    await expect.poll(() => flights(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^\/card_/)]));
    await page.waitForTimeout(1300);
    if (await page.locator('.dice-rollable').count()) { await page.keyboard.press(' '); await page.waitForTimeout(1200); }
  }
  await knight.click();
  const confirm = page.getByRole('dialog', { name: /Knight/ });
  await expect(confirm).toBeVisible();
  await expect(page.locator('[data-legal-placement="robber"]')).toHaveCount(0);
  await confirm.getByRole('button', { name: 'Cancel' }).click();

  // Dice pulse with no outline when they can be rolled.
  await page.keyboard.press('e');
  await expect(page.locator('.dice-rollable')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' }); // the pulse is off for reduced-motion users
  expect(await animation(page, '.dice-rollable img')).toEqual(['dice-pulse']);
});

test('three players: settlement ghost, double-click, setup flights, trade flights, background turn alert', async ({ browser }) => {
  const names = ['Ada', 'Bea', 'Cam'];
  const pages = await Promise.all(names.map(async () => (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()));
  const turnOf = (index: number) => expect(pages[index]!.locator('.hud-turn strong')).toHaveText(`${names[index]}'s turn`, { timeout: 15_000 });
  await pages[0]!.goto('/');
  await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
  await pages[0]!.getByLabel('Your name').fill(names[0]!);
  await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
  await expect(pages[0]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
  for (let i = 1; i < 3; i++) {
    await pages[i]!.goto(pages[0]!.url());
    await pages[i]!.getByLabel('Your name').fill(names[i]!);
    await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
    await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
  }
  for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
  await pages[0]!.getByRole('button', { name: /Start game/ }).click();
  for (const page of pages) await expect(page.locator('svg.board')).toBeVisible();

  // Bea's tab is in the background: her turn marks the tab title.
  await pages[1]!.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));

  // Ada: hovering a settlement spot previews the settlement; double-click places it and the road.
  const ada = pages[0]!;
  await turnOf(0);
  const spots = ada.locator('[data-legal-placement="settlement"]');
  await spots.first().hover({ force: true });
  await expect(ada.locator('image.placement-ghost')).toHaveAttribute('href', /settlement_/);
  const pieces = await ada.locator('.board-piece').count();
  await spots.nth(5).dblclick({ force: true });
  await expect(ada.locator('.board-piece')).toHaveCount(pieces + 1);
  await ada.locator('[data-legal-placement="road"]').first().dblclick({ force: true });

  const place = async (index: number) => {
    const page = pages[index]!;
    await turnOf(index);
    await page.locator('[data-legal-placement="settlement"]').first().click({ force: true });
    await page.getByRole('button', { name: 'Confirm settlement' }).click();
    await page.locator('[data-legal-placement="road"]').first().click({ force: true });
    await page.getByRole('button', { name: 'Confirm road' }).click();
  };
  await turnOf(1);
  await expect.poll(() => pages[1]!.title()).toMatch(/^Your turn · /);
  await place(1);
  await place(2);

  // Second settlements: starting cards fly from their land hexes on the settler's screen.
  for (const index of [2, 1, 0]) {
    const page = pages[index]!;
    await turnOf(index);
    const spot = (await yieldingSpots(page))[index * 3]!;
    await page.locator('[data-legal-placement="settlement"]').nth(spot).click({ force: true });
    await page.getByRole('button', { name: 'Confirm settlement' }).click();
    await expect.poll(async () => Object.values(await hand(page)).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    await page.locator('[data-legal-placement="road"]').first().click({ force: true });
    await page.getByRole('button', { name: 'Confirm road' }).click();
  }

  // A player trade: both traders see their gained cards face up; the third player only sees card backs.
  for (let round = 0; round < 12; round++) {
    const proposerIndex = round % names.length;
    const proposer = pages[proposerIndex]!;
    // Ada both ends the setup and rolls first, so her name alone does not mean the dice are ready.
    await turnOf(proposerIndex);
    await expect(proposer.locator('.dice-rollable')).toBeVisible();
    await proposer.keyboard.press(' ');
    await expect(proposer.locator('.dice-rollable')).toHaveCount(0);
    await proposer.waitForTimeout(1500);
    if (await proposer.locator('[data-legal-placement="robber"]').count()) {
      await proposer.locator('[data-legal-placement="robber"]').first().click({ force: true });
      await proposer.getByRole('button', { name: 'Confirm robber' }).click();
      const victim = proposer.getByRole('dialog', { name: 'Choose a player to rob' });
      if (await victim.count()) await victim.locator('button').first().click();
      await proposer.waitForTimeout(1200);
    }
    // Production and robber flights must be gone, so every flight checked below belongs to the trade.
    for (const page of pages) await expect.poll(() => flights(page)).toEqual([]);
    const hands = await Promise.all(pages.map(hand));
    let pick: { partner: number; give: string; get: string } | undefined;
    for (let partner = 0; partner < 3 && !pick; partner++) if (partner !== proposerIndex)
      for (const give of Object.keys(hands[proposerIndex]!)) for (const get of Object.keys(hands[partner]!))
        if (!pick && give !== get && hands[proposerIndex]![give]! > 0 && hands[partner]![get]! > 0) pick = { partner, give, get };
    if (!pick) { await proposer.keyboard.press('e'); continue; }
    const partner = pages[pick.partner]!, third = pages[3 - proposerIndex - pick.partner]!;
    await expect(proposer.getByRole('button', { name: 'Trade', exact: true })).toBeEnabled();
    await proposer.keyboard.press('t');
    const panel = proposer.getByRole('dialog', { name: 'Trade' });
    await panel.getByLabel(`Give ${label(pick.give)}`, { exact: true }).click();
    await panel.getByLabel(`Receive ${label(pick.get)}`, { exact: true }).click();
    await panel.getByRole('button', { name: 'Offer to everyone' }).click();
    await partner.getByRole('button', { name: 'Accept', exact: true }).click();
    await proposer.getByLabel(`Accept trade with ${names[pick.partner]}`).click();
    await expect.poll(() => flights(proposer)).toContain(`/card_${pick.get}.svg`);
    await expect.poll(() => flights(partner)).toContain(`/card_${pick.give}.svg`);
    await expect.poll(() => flights(third)).toContain('/card_rescardback.svg');
    expect((await flights(third)).filter(src => src !== '/card_rescardback.svg')).toEqual([]);
    return;
  }
  throw new Error('No player trade was possible in 12 turns');
});

test('low-time warning ticks at 10 and 5 seconds only for the player who must act', async ({ browser }) => {
  const names = ['Ada', 'Bea', 'Cam'];
  const pages = await Promise.all(names.map(async () => {
    const page = await (await browser.newContext()).newPage();
    // Record the pitch of every synthesized note; the warning is the only cue at 988 Hz.
    await page.addInitScript(() => {
      const notes: number[] = (window as unknown as { __notes: number[] }).__notes = [];
      const create = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const oscillator = create.call(this);
        const set = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
        oscillator.frequency.setValueAtTime = (value: number, time: number) => { notes.push(value); return set(value, time); };
        return oscillator;
      };
    });
    await page.clock.install();
    await page.clock.resume();
    return page;
  }));
  const warnings = (page: Page) => page.evaluate(() => (window as unknown as { __notes: number[] }).__notes.filter(note => note === 988).length);
  await pages[0]!.goto('/');
  await pages[0]!.getByRole('button', { name: /Host a game/ }).click();
  await pages[0]!.getByLabel('Your name').fill(names[0]!);
  await pages[0]!.getByRole('button', { name: /Create a private table/ }).click();
  for (let step = 0; step < 3; step++) await pages[0]!.getByRole('button', { name: 'Longer turn timer' }).click();
  await expect(pages[0]!.getByRole('group', { name: 'Turn timer' })).toContainText('90 s');
  for (let i = 1; i < 3; i++) {
    await pages[i]!.goto(pages[0]!.url());
    await pages[i]!.getByLabel('Your name').fill(names[i]!);
    await pages[i]!.getByRole('button', { name: /Join a table/ }).click();
    await expect(pages[i]!.getByRole('heading', { name: 'Game mode' })).toBeVisible();
  }
  for (const page of pages) await page.getByRole('button', { name: 'Ready to sail' }).click();
  await pages[0]!.getByRole('button', { name: /Start game/ }).click();
  // The turn timer sits in the current player's row, for every viewer.
  await expect(pages[1]!.locator('.player-line.current [role="timer"]')).toBeVisible();
  await expect(pages[0]!.locator('[role="timer"]')).toHaveCount(1);
  const timer = pages[0]!.locator('.player-line.current [role="timer"]');
  await expect(timer).toBeVisible();
  const seconds = async () => Number((await timer.getAttribute('aria-label'))!.match(/(\d+) seconds/)![1]);
  // Jump each page's clock to just before the 10-second mark, then the 5-second mark.
  for (const [mark, expected] of [[10, 2], [5, 4]] as const) {
    const jump = (await seconds() - mark + 0.5) * 1000;
    for (const page of pages) await page.clock.fastForward(jump);
    await expect(pages[0]!.locator('.player-line.current .countdown-urgent')).toBeVisible();
    await expect.poll(() => warnings(pages[0]!)).toBe(expected);
  }
  await pages[0]!.screenshot({ path: 'test-results/countdown-urgent.png' });
  expect(await warnings(pages[1]!)).toBe(0);
  expect(await warnings(pages[2]!)).toBe(0);
});
