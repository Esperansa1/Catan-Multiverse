import { describe, expect, it } from 'vitest';
import {
  BASE_NUMBERS, BASE_TILES, CLASSIC_SKINS, DEFAULT_SETTINGS, EXTENDED_NUMBERS, EXTENDED_TILES, GameState, GAME_SKINS, MAPS, PLAYER_SKINS, applyAction, createBoard, createGame,
  hooksFor, legalActions, parsePlayerSkins, parseSettings, playerView, seededRandom, timersForTurn
} from '../src/index.js';
import { expectViewsHideSecrets, finishSetup, people } from './helpers.js';

const BOARDS_PER_MAP = 300;
const touching = (a: { q: number; r: number }, b: { q: number; r: number }) =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r)) === 1;
const sorted = (values: readonly (string | number)[]) => [...values].sort();

describe('fresh boards every game', () => {
  it.each([
    { id: 'classic', players: 4, tiles: BASE_TILES, numbers: BASE_NUMBERS },
    { id: 'grandIsland', players: 6, tiles: EXTENDED_TILES, numbers: EXTENDED_NUMBERS }
  ])(`$id: ${BOARDS_PER_MAP} seeds keep the tile and token mix, and 6 and 8 never touch`, ({ id, players, tiles, numbers }) => {
    const layouts = new Set<string>();
    for (let seed = 1; seed <= BOARDS_PER_MAP; seed++) {
      const hexes = Object.values(createBoard(id, seed, players).hexes);
      expect(sorted(hexes.map(h => h.terrain))).toEqual(sorted(tiles));
      expect(sorted(hexes.flatMap(h => h.number ?? []))).toEqual(sorted(numbers));
      const red = hexes.filter(h => h.number === 6 || h.number === 8);
      for (const a of red) for (const b of red) expect(a !== b && touching(a, b), `seed ${seed}`).toBe(false);
      layouts.add(hexes.map(h => `${h.terrain}${h.number}`).join());
    }
    expect(layouts.size).toBeGreaterThan(BOARDS_PER_MAP * 0.95);
  });
  it('every map builds for each player count it supports, so the lobby can preview it', () => {
    for (const map of MAPS) for (const n of map.supportedPlayers) expect(Object.keys(createBoard(map.id, 1, n).hexes).length, map.id).toBeGreaterThan(0);
  });
});

describe('host settings', () => {
  it('parses partial updates and rejects values out of range', () => {
    const merged = parseSettings({ targetScore: 12 }, { ...DEFAULT_SETTINGS, hideBank: true });
    expect(merged).toEqual({ ...DEFAULT_SETTINGS, targetScore: 12, hideBank: true });
    for (const bad of [{ targetScore: 2 }, { targetScore: 21 }, { targetScore: 10.5 }, { discardLimit: 4 }, { discardLimit: 21 },
      { discardLimit: '9' }, { targetScore: null }, null]) expect(() => parseSettings(bad, DEFAULT_SETTINGS)).toThrow();
  });
  it('takes every skin on the list, refuses any other, and the whole table sees the chosen one', () => {
    for (const robber of GAME_SKINS.robber) expect(parseSettings({ skins: { robber } }, DEFAULT_SETTINGS)).toEqual({ ...DEFAULT_SETTINGS, skins: { ...DEFAULT_SETTINGS.skins, robber } });
    for (const robber of ['nobody', '', '../secret', 0, null, undefined, ['ninja']]) expect(() => parseSettings({ skins: { robber } }, DEFAULT_SETTINGS)).toThrow('Invalid skin');
    for (const skins of [null, 'ninja', ['ninja'], { nobody: 'classic' }, { toString: 'classic' }, JSON.parse('{"__proto__":"classic"}')]) expect(() => parseSettings({ skins }, DEFAULT_SETTINGS)).toThrow('Invalid skin');
    expect(parseSettings({ skins: {} }, { ...DEFAULT_SETTINGS, skins: { robber: 'gnome', pirate: 'shark' } }).skins).toEqual({ robber: 'gnome', pirate: 'shark' });
    expect(createGame(people(3), 'classic', 1).settings.skins.robber).toBe('classic');
    const game = createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { skins: { ...DEFAULT_SETTINGS.skins, robber: 'ninja' } });
    for (const viewer of [game.players[1]!.id, 'nobody']) expect(playerView(game, viewer).settings.skins.robber).toBe('ninja');
  });
  it('takes the looks of a player\'s own pieces, refuses those of the game or of nobody, and shows each player\'s to the whole table', () => {
    for (const [kind, ids] of Object.entries(PLAYER_SKINS)) for (const id of ids) expect(parsePlayerSkins({ [kind]: id }, CLASSIC_SKINS)).toEqual({ ...CLASSIC_SKINS, [kind]: id });
    expect(parsePlayerSkins({ road: 'rails' }, { ...CLASSIC_SKINS, city: 'tall' })).toEqual({ ...CLASSIC_SKINS, city: 'tall', road: 'rails' });
    for (const skins of [null, 'tent', ['tent'], { robber: 'ninja' }, { settlement: 'castle' }, { city: null }, JSON.parse('{"__proto__":"classic"}')]) expect(() => parsePlayerSkins(skins, CLASSIC_SKINS)).toThrow('Invalid skin');
    expect(() => parseSettings({ skins: { settlement: 'tent' } }, DEFAULT_SETTINGS)).toThrow('Invalid skin');
    const [a, b, c] = people(3), game = createGame([{ ...a!, skins: { ...CLASSIC_SKINS, city: 'tall' } }, { ...b!, skins: { ...CLASSIC_SKINS, city: 'castle' } }, c!], 'classic', 1);
    for (const viewer of [a!.id, b!.id, 'nobody']) expect(playerView(game, viewer).players.map(player => player.skins.city)).toEqual(['tall', 'castle', 'classic']);
  });
  it('derives the decision timer from the turn timer step', () => {
    expect(timersForTurn(0)).toEqual({ turnMs: 0, decisionMs: 0 });
    expect(timersForTurn(30)).toEqual({ turnMs: 30_000, decisionMs: 30_000 });
    expect(timersForTurn(90)).toEqual({ turnMs: 90_000, decisionMs: 30_000 });
    expect(timersForTurn(180)).toEqual({ turnMs: 180_000, decisionMs: 60_000 });
  });
  it('uses the chosen points to win, or the mode\'s own target when none is chosen', () => {
    expect(createGame(people(3), 'classic', 1).targetScore).toBe(10);
    expect(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { targetScore: 4 }).targetScore).toBe(4);
    expect(createGame(people(3), 'classic', 1, ['citiesKnights'], 'citiesKnights').targetScore).toBe(13);
    expect(createGame(people(3), 'classic', 1, ['citiesKnights'], 'citiesKnights', 1, undefined, { targetScore: 5 }).targetScore).toBe(5);
    // Two settlements give 2 points; with 3 to win a victory point card ends the game.
    let s = finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { targetScore: 3 }));
    s.phase = 'action';
    const p = s.players[0]!;
    p.hand = { wool: 1, grain: 1, ore: 1 };
    s.deck = ['victoryPoint', ...s.deck.filter(card => card !== 'victoryPoint')];
    s = applyAction(s, p.id, { type: 'buyDevelopment', card: 'victoryPoint' });
    expect(s.winner).toBe(p.id);
    expect(s.phase).toBe('finished');
  });
  it('scenario win checks use the chosen points to win', () => {
    for (const [map, scenario] of [['tb-fishermen', 'fishermen'], ['tb-traders', 'tradersBarbarians']] as const) {
      const s = createGame(people(3), map, 1, ['tradersBarbarians'], scenario, 1, undefined, { targetScore: 4 });
      const p = s.players[0]!;
      const wins = () => hooksFor(s).winCheck(s, p) ?? p.victoryPoints >= s.targetScore;
      p.victoryPoints = 3;
      expect(wins(), scenario).toBe(false);
      p.victoryPoints = 4;
      expect(wins(), scenario).toBe(true);
    }
  });
  it('applies the chosen discard limit on a 7', () => {
    const rollSeven = (limit: number, cards: number) => {
      const s = finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { discardLimit: limit }));
      s.players[1]!.hand = { brick: cards };
      s.bank.brick = 19 - cards - s.players.reduce((n, p, i) => n + (i === 1 ? 0 : p.hand.brick ?? 0), 0);
      return applyAction(s, 'p0', { type: 'roll', dice: [3, 4] }).pending.find(d => d.kind === 'discard' && d.player === 'p1');
    };
    expect(rollSeven(7, 8)?.count).toBe(4);
    expect(rollSeven(9, 9)).toBeUndefined();
    expect(rollSeven(9, 10)?.count).toBe(5);
    expect(rollSeven(5, 6)?.count).toBe(3);
  });
});

describe('house rules', () => {
  const robberHexes = (s: GameState) => playerView(s, 'p0').legal.robberHexes;
  const robberReady = (settings: { friendlyRobber: boolean }) => {
    const s = finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, settings));
    s.phase = 'robber';
    return s;
  };
  it('friendly robber spares hexes next to players with 2 or fewer visible points, unless every hex is spared', () => {
    const plain = robberReady({ friendlyRobber: false });
    const friendly = robberReady({ friendlyRobber: true });
    const built = (s: GameState, hex: string) => s.board.hexes[hex]!.vertices.some(v => s.players.some(p => p.settlements.includes(v)));
    // Right after setup everyone has 2 points: only hexes with no building next to them are open.
    expect(robberHexes(friendly)).toEqual(robberHexes(plain).filter(hex => !built(plain, hex)));
    // When every hex is spared, the robber may go anywhere.
    const crowded = structuredClone(friendly);
    crowded.players[1]!.settlements.push(...Object.values(crowded.board.hexes).map(h => h.vertices[0]!));
    expect(robberHexes(crowded)).toEqual(robberHexes(plain));
    // Player 1 reaches 3 points; a victory point card does not count, because others cannot see it.
    for (const s of [friendly, plain]) { s.players[1]!.victoryPoints = 3; s.players[2]!.victoryPoints = 3; s.players[2]!.development = ['victoryPoint']; }
    const nextToLow = (s: GameState, hex: string) => s.board.hexes[hex]!.vertices.some(v =>
      [s.players[0]!, s.players[2]!].some(p => p.settlements.includes(v)));
    const allowed = robberHexes(friendly);
    expect(allowed.length).toBeGreaterThan(0);
    expect(allowed.some(hex => nextToLow(friendly, hex))).toBe(false);
    expect(allowed.length).toBeLessThan(robberHexes(plain).length);
    const blocked = robberHexes(plain).find(hex => !allowed.includes(hex))!;
    expect(() => applyAction(friendly, 'p0', { type: 'moveRobber', hex: blocked })).toThrow();
  });
  it('balanced dice deal every outcome once before reshuffling and stay off the players\' views', () => {
    let s = finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { balancedDice: true }));
    const random = seededRandom(9);
    const seen = new Set<string>();
    for (let i = 0; i < 31; i++) {
      s.phase = 'roll'; s.pending = []; s.turn = 0;
      s = applyAction(s, 'p0', { type: 'roll' }, random);
      seen.add(s.dice!.join());
      expect(s.diceDeck!.length).toBe(35 - i);
    }
    expect(seen.size).toBe(31);
    s.phase = 'roll'; s.pending = []; s.turn = 0;
    s = applyAction(s, 'p0', { type: 'roll' }, random);
    expect(s.diceDeck).toHaveLength(35);
    for (const viewer of ['p0', 'p1']) expect((playerView(s, viewer) as Record<string, unknown>).diceDeck).toBeUndefined();
    expectViewsHideSecrets(s);
  });
  it('hide bank cards shows each viewer only whether a pile is empty, and the server still enforces the limit', () => {
    const s = finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, undefined, { hideBank: true }));
    s.bank.ore = 0;
    for (const viewer of ['p0', 'p1']) {
      const view = playerView(s, viewer);
      expect(view.bank.ore).toBe(0);
      for (const id of ['brick', 'lumber', 'wool', 'grain']) expect(view.bank[id]).toBe(1);
      expect(legalActions(s, viewer).some(a => a.type === 'bankTrade' && a.receive === 'ore')).toBe(false);
    }
    expect(s.bank.brick).toBeGreaterThan(1);
    s.phase = 'action';
    s.players[0]!.hand = { brick: 4 };
    expect(() => applyAction(s, 'p0', { type: 'bankTrade', give: 'brick', receive: 'ore', rate: 4 })).toThrow();
    const shown = finishSetup(createGame(people(3), 'classic', 1));
    expect(playerView(shown, 'p1').bank).toEqual(shown.bank);
  });
});
