import { test, expect, type Page } from '@playwright/test';
import { applyAction, createGame, legalActions } from '@hex/rules';
import { flights, hand, hostTable, joinBots, joinTable, loadState, menuPage, openSandbox, openStop, sandboxSeats, skipAnimations, startGame } from './lobby';

const animation = (page: Page, selector: string) =>
  page.$$eval(selector, elements => [...new Set(elements.map(element => getComputedStyle(element).animationName))]);
const label = (card: string) => card[0]!.toUpperCase() + card.slice(1);

test('table interactions: ghosts, selection pause, double-click, shortcuts, sound settings, bank flight, knight check', async ({ browser }) => {
  const page = await menuPage(browser, { clock: true });
  await openSandbox(page);

  // Sound files are the bundled Kenney recordings.
  for (const file of ['dice-roll', 'knock-settlement', 'knock-city', 'card-land']) {
    const response = await page.request.get(`/sounds/${file}.ogg`);
    expect(response.status(), file).toBe(200);
    expect(response.headers()['content-type'], file).toContain('audio/ogg');
  }

  // The stage is sea tiles.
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
  await expect(guide.getByText('On your turn, roll first.')).toBeVisible(); // the rules of the game on the table lie open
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
  await openSandbox(page);
  await page.getByRole('button', { name: 'Table menu' }).first().click();
  await expect(menu.getByLabel('Volume')).toHaveValue('40');
  await menu.getByRole('button', { name: 'Close table menu' }).click();

  // A bank trade flies the bought card from its bank slot.
  const before = await hand(page);
  const give = Object.keys(before).find(card => before[card]! >= 4)!;
  const receive = Object.keys(before).find(card => card !== give)!;
  await page.keyboard.press('t');
  const trade = page.getByRole('dialog', { name: 'Trade' });
  for (let i = 0; i < 4; i++) await trade.getByLabel(`Give ${label(give)}`, { exact: true }).click();
  await trade.getByLabel(`Receive ${label(receive)}`, { exact: true }).click();
  await trade.getByRole('button', { name: 'Trade with bank' }).click();
  await expect.poll(() => flights(page)).toContain(`/card_${receive}.svg`);
  await page.clock.fastForward(2_500); // it lands

  // Buying a card flies its face into the hand; a Knight asks before any robber spot appears.
  await page.keyboard.press('m');
  await menu.getByRole('button', { name: 'Refill resources' }).click();
  await menu.getByRole('button', { name: 'Close table menu' }).click();
  await expect(page.locator('.resource-flight')).toHaveCount(0);
  await page.keyboard.press('d');
  await expect.poll(() => flights(page)).toEqual([expect.stringMatching(/^\/card_/)]);
  const knight = page.locator('.development-cards button:not([disabled])', { has: page.getByAltText('Knight') }).first();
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

/** The names of the animations that started since the last look, each once. A start is reported with the next frame. */
const started = (page: Page) => page.evaluate(async () => {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  return [...new Set((window as unknown as { started: string[] }).started.splice(0))].sort();
});

/** The same, once nothing new has started for 12 frames: a busy computer draws part of a change, such as the log's flags, some frames later. */
const settled = async (page: Page) => {
  await page.evaluate(async () => {
    const { started } = window as unknown as { started: string[] };
    for (let quiet = 0, count = started.length; quiet < 12; quiet = started.length === count ? quiet + 1 : 0) {
      count = started.length; await new Promise(done => requestAnimationFrame(done));
    }
  });
  return started(page);
};
/** Ends what moves, and forgets it. */
const rest = async (page: Page) => { await settled(page); await skipAnimations(page); await started(page); };

test('what happens on the table is seen: a roll, a new piece, points, an award, the robber; nothing else moves', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const names: string[] = (window as unknown as { started: string[] }).started = [];
    document.addEventListener('animationstart', event => names.push(event.animationName.replace(/-[01]$/, ''))); // `usePop` has two of each, in turn
  });
  const ids = await sandboxSeats(page), seats = ['Ada', 'Bea', 'Cam'].map((name, i) => ({ id: ids[i]!, name }));
  let s = createGame(seats, 'classic', 7);
  while (s.phase.startsWith('setup')) { const actor = s.players[s.turn]!.id; s = applyAction(s, actor, legalActions(s, actor)[0]!); }
  await loadState(page, s, 'before the roll');
  await rest(page);
  const numbers = Object.values(s.board.hexes).map(hex => hex.number), eights = numbers.filter(number => number === 8).length;
  await loadState(page, structuredClone(s), 'nothing changed');
  expect((await settled(page)).filter(name => name !== 'dice-pulse')).toEqual([]); // the dice wait to be rolled

  s = applyAction(s, ids[0]!, { type: 'roll', dice: [3, 5] });
  await loadState(page, s, 'a roll');
  await expect(page.locator('.hex-paid')).toHaveCount(eights);
  await expect(page.locator('.number-token-paid')).toHaveCount(eights);
  const seen: string[] = []; // the hexes wait a moment for the dice
  await expect.poll(async () => { seen.push(...await started(page)); return seen; }).toEqual(expect.arrayContaining(['dice-tumble', 'hex-paid', 'token-hop']));
  await expect(page.locator('.piece-ring')).toHaveCount(0); // they were there before

  await rest(page);
  const next = structuredClone(s), [ada, bea] = next.players as [typeof next.players[0], typeof next.players[0]];
  bea.roads.push(Object.keys(next.board.edges).find(id => !next.players.some(player => player.roads.includes(id)))!);
  next.longestRoad = ada.id; ada.victoryPoints += 2;
  next.board = { ...next.board, robber: Object.keys(next.board.hexes).find(id => id !== next.board.robber)! };
  await loadState(page, next, 'a road and an award');
  await expect(page.locator('.piece-ring')).toHaveCount(1);
  await expect(page.locator(`[data-gain="${ids[0]}"] .islet-gain`)).toHaveText('+2');
  const names = await settled(page);
  expect(names).toEqual(expect.arrayContaining(['islet-gain', 'medal-hung', 'road-laid', 'robber-hop']));
  expect(names).not.toContain('dice-tumble');
  expect(names).not.toContain('piece-drop');
  // Whatever moves comes to rest; only the dice may go on, while they wait to be rolled.
  expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.effect!.getComputedTiming().endTime === Infinity).length)).toBe(0);
  await page.close();
});

test('panels, spots, cards and switches each have a sound, and mute silences them', async ({ browser }) => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const heard: number[] = (window as unknown as { heard: number[] }).heard = [];
    const set = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function (value, time) { if (value > 20) heard.push(value); return set.call(this, value, time); }; // pitches; loudness stays under 1
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: number[] }).heard.splice(0));
  /** The first note of each cue (`NOTES`, sound.ts). */
  const OPEN = 800, CLOSE = 2000, SPOT = 520, TOGGLE = 660, PICK = 3400, TAP = 440;
  await page.goto('/');
  await page.getByRole('button', { name: /Host/ }).first().click(); // the menu is not silent either
  await expect.poll(heard).toContain(TAP);
  await openSandbox(page); await heard();
  await page.keyboard.press('h');
  await expect.poll(heard).toContain(OPEN);
  await page.keyboard.press('h');
  await expect.poll(heard).toContain(CLOSE);
  await page.keyboard.press('r');
  await page.locator('[data-legal-placement="road"]').first().click({ force: true });
  await expect.poll(heard).toContain(SPOT);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.locator('[data-self-resource]:not(:disabled)').first().click();
  await expect.poll(heard).toContain(PICK);
  await page.getByRole('button', { name: 'Mute sound' }).click();
  await page.keyboard.press('h'); await page.keyboard.press('h');
  await heard();
  await page.keyboard.press('h');
  await expect(page.locator('.guide-panel')).toBeVisible();
  expect(await heard()).toEqual([]);
  await page.keyboard.press('h');
  await page.getByRole('button', { name: 'Unmute sound' }).click();
  await expect.poll(heard).toContain(TOGGLE);
  await page.close();
});

test('low-time warning ticks at 10 and 5 seconds only for the player who must act', async ({ browser }) => {
  const contexts = await Promise.all([1, 2].map(() => browser.newContext()));
  const [host, guest] = await Promise.all(contexts.map(async context => {
    const page = await context.newPage();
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
  })) as [Page, Page];
  const warnings = (page: Page) => page.evaluate(() => (window as unknown as { __notes: number[] }).__notes.filter(note => note === 988).length);
  await hostTable(host);
  await openStop(host, 'Rules');
  for (let step = 0; step < 3; step++) await host.getByRole('button', { name: 'Longer turn timer' }).click();
  await expect(host.getByRole('group', { name: 'Turn timer' })).toContainText('90 s');
  await joinTable(guest, host.url(), 'Bea');
  await joinBots(host, ['Cam']);
  await startGame(host, guest);
  // The turn timer sits on the current player's islet, for every viewer.
  await expect(guest.locator('.islet.current [role="timer"]')).toBeVisible();
  await expect(host.locator('.islet [role="timer"]')).toHaveCount(1);
  const timer = host.locator('.islet.current [role="timer"]');
  await expect(timer).toBeVisible();
  const seconds = async () => Number((await timer.getAttribute('aria-label'))!.match(/(\d+) seconds/)![1]);
  // Jump each page's clock to just before the 10-second mark, then the 5-second mark.
  for (const [mark, expected] of [[10, 2], [5, 4]] as const) {
    const jump = (await seconds() - mark + 0.5) * 1000;
    for (const page of [host, guest]) await page.clock.fastForward(jump);
    await expect(host.locator('.islet.current .countdown-urgent')).toBeVisible();
    await expect.poll(() => warnings(host)).toBe(expected);
  }
  expect(await warnings(guest)).toBe(0);
  await Promise.all(contexts.map(context => context.close()));
});

test('every cue can be heard, none is distorted, and the sea is a choice', async ({ browser }) => {
  const page = await menuPage(browser);
  await page.goto('/');
  const measured = await page.evaluate(async () => {
    const { cues, synthesize } = (window as unknown as { hexSound: { cues: string[]; synthesize(audio: BaseAudioContext, cue: string, begin: number, loudness: number): void } }).hexSound;
    return Promise.all(cues.map(async cue => {
      const audio = new OfflineAudioContext(1, 44_100 * 3, 44_100); synthesize(audio, cue, 0, 1);
      const wave = (await audio.startRendering()).getChannelData(0); let peak = 0, end = 0;
      wave.forEach((value, index) => { peak = Math.max(peak, Math.abs(value)); if (Math.abs(value) > .002) end = index; });
      return { cue, peak, seconds: end / 44_100 };
    }));
  });
  expect(measured.length).toBeGreaterThan(50);
  // At full volume a cue may take a third of the range at most, so three at once still fit.
  expect(measured.filter(({ peak, seconds }) => peak < .02 || peak > .34 || seconds < .03 || seconds > 2.2)).toEqual([]);

  // The sea is off until the player asks for it, and the choice is kept.
  await openSandbox(page);
  await page.keyboard.press('m');
  const sea = page.getByRole('dialog', { name: 'Table menu' }).getByLabel('Sea in the background');
  await expect(sea).not.toBeChecked();
  await sea.check();
  expect(await page.evaluate(() => localStorage.getItem('hex-harbor:sea'))).toBe('on');
});
