import { describe, expect, it } from 'vitest';
import { SEAFARERS_SCENARIOS, applyAction, legalShipEdges, createGame, hooksFor, legalActions, movableShips, pick, playerView, roadLength, seaState, seededRandom, type Action, type GameState, type Terrain } from '../src/index.js';
import { CLOTH_RULES, type ClothState } from '../src/seafarers/cloth.js';
import type { PirateState } from '../src/seafarers/pirates.js';
import { scenarioMapBlueprint } from '../src/seafarers/scenarios.js';
import { WONDER_RULES } from '../src/seafarers/wonders.js';
import { expectOffersAccepted, people } from './helpers.js';

/** Hex and disc counts and ports from the component table next to each rulebook map. [gold, hills, forests, pastures, fields, mountains, deserts] */
const TABLES: Record<string, { terrain: number[]; numbers: Record<number, number>; ports: [number, number]; fog?: number }> = {
  'headingForNewShores:3': { terrain: [2, 4, 3, 5, 4, 4, 0], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 8: 3, 9: 2, 10: 3, 11: 2, 12: 1 }, ports: [5, 3] },
  'headingForNewShores:4': { terrain: [2, 5, 5, 5, 5, 5, 1], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] },
  'fourIslands:3': { terrain: [0, 4, 4, 4, 4, 4, 0], numbers: { 2: 1, 3: 2, 4: 2, 5: 3, 6: 2, 8: 2, 9: 3, 10: 2, 11: 2, 12: 1 }, ports: [5, 4] },
  'fourIslands:4': { terrain: [0, 4, 5, 5, 5, 4, 0], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] },
  'fogIslands:3': { terrain: [0, 2, 4, 4, 2, 2, 0], numbers: { 3: 1, 4: 1, 5: 2, 6: 2, 8: 2, 9: 2, 10: 1, 11: 2, 12: 1 }, ports: [5, 3], fog: 12 },
  'fogIslands:4': { terrain: [0, 3, 4, 4, 3, 3, 0], numbers: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 1, 12: 1 }, ports: [5, 4], fog: 12 },
  'throughTheDesert:3': { terrain: [2, 3, 5, 4, 4, 4, 3], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 2, 11: 1, 12: 1 }, ports: [5, 3] },
  'throughTheDesert:4': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 }, ports: [5, 4] },
  'forgottenTribe': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 2, 4: 2, 5: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 1 }, ports: [0, 0] },
  'clothForCatan': { terrain: [2, 3, 4, 4, 5, 4, 2], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 }, ports: [5, 4] },
  'pirateIslands': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 1, 3: 2, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 2, 12: 1 }, ports: [5, 3] },
  'wondersOfCatan': { terrain: [2, 5, 5, 5, 5, 5, 3], numbers: { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 1 }, ports: [5, 4] }
};
const ORDER: Terrain[] = ['gold', 'brick', 'lumber', 'wool', 'grain', 'ore', 'desert'];
const mapOf = (scenario: string) => `seafarers-${scenario}`;
const game = (scenario: string, players: number, seed = 1) => createGame(people(players), mapOf(scenario), seed, ['seafarers'], scenario, seed);

describe('Seafarers maps match the rulebook tables', () => {
  for (const [key, table] of Object.entries(TABLES)) {
    const [scenario, count] = key.split(':') as [string, string | undefined];
    for (const players of count ? [Number(count)] : [3, 4]) it(`${scenario} for ${players} players`, () => {
      const s = game(scenario, players);
      const hexes = Object.values(s.board.hexes);
      expect(ORDER.map(t => hexes.filter(h => h.terrain === t).length)).toEqual(table.terrain);
      expect(hexes.filter(h => h.terrain === 'fog').length).toBe(table.fog ?? 0);
      const numbers: Record<number, number> = {};
      for (const h of hexes) if (h.number) numbers[h.number] = (numbers[h.number] ?? 0) + 1;
      // Village discs (Cloth for Catan) are counted in the book's table too.
      for (const v of seaState(s).info.villages) numbers[v.number] = (numbers[v.number] ?? 0) + 1;
      expect(numbers).toEqual(table.numbers);
      const ports = Object.values(s.board.vertices).filter(v => v.port);
      const tokens = seaState(s).tokens.filter(t => t.kind === 'port');
      const any = (ports.filter(v => v.port === 'any').length) / 2 + tokens.filter(t => t.port === 'any').length;
      const special = (ports.filter(v => v.port !== 'any').length) / 2 + tokens.filter(t => t.port !== 'any').length;
      expect([special, any]).toEqual(scenario === 'forgottenTribe' ? [5, 1] : table.ports);
    });
  }
  it('registers every scenario with maps for 3 and 4 players', () => {
    for (const scenario of SEAFARERS_SCENARIOS) for (const players of [3, 4]) expect(() => game(scenario, players)).not.toThrow();
  });
});

describe('Seafarers rules', () => {
  it('never sends fog stacks or the fortress/info data to any viewer', () => {
    const s = game('fogIslands', 3);
    expect(seaState(s).fog!.terrain.length).toBeGreaterThan(0);
    for (const p of s.players) {
      const view = playerView(s, p.id).moduleState.seafarers as Record<string, unknown>;
      expect(view.fog).toBeUndefined(); expect(view.info).toBeUndefined();
      expect(view.fogRemaining).toBe(seaState(s).fog!.terrain.length);
      expect(JSON.stringify(view)).not.toContain(JSON.stringify(seaState(s).fog!.terrain));
    }
  });

  it('exposes ship commands to the active player only', () => {
    let s = game('headingForNewShores', 3);
    const first = s.players[s.turn]!;
    s = applyAction(s, first.id, legalActions(s, first.id).find(a => a.type === 'placeSettlement')!);
    expect(legalActions(s, first.id).some(a => a.type === 'extension' && a.command === 'buildShip')).toBe(true);
    const other = s.players.find(p => p.id !== first.id)!;
    expect(playerView(s, other.id).legal.extensions).toEqual([]);
  });

  it('starts Pirate Islands with a fortress, a line start and 3 lairs per player', () => {
    for (const players of [3, 4]) {
      const s = game('pirateIslands', players);
      const mine = seaState(s).extra.pirates as { fortresses: Record<string, { lairs: number }>; pirate?: unknown };
      expect(Object.keys(mine.fortresses)).toHaveLength(players);
      for (const f of Object.values(mine.fortresses)) expect(f.lairs).toBe(3);
      for (const p of s.players) { expect(p.settlements).toHaveLength(1); expect(p.pieces.ships).toHaveLength(1); }
      expect(seaState(s).pirate).toBeTruthy();
    }
  });
  it('a first settlement may only go where the scenario starts', () => {
    const starts = Object.fromEntries(SEAFARERS_SCENARIOS.map(scenario => { const s = game(scenario, 3);
      return [scenario, new Set(legalActions(s, 'p0').flatMap(a => a.type === 'placeSettlement' ? s.board.vertices[a.vertex]!.hexes.flatMap(h => seaState(s).regions[h] ?? []) : [])).size]; }));
    expect(starts, 'islands open to a first settlement').toEqual({ headingForNewShores: 1, fourIslands: 4, fogIslands: 2, throughTheDesert: 1, forgottenTribe: 1, clothForCatan: 2, pirateIslands: 1, wondersOfCatan: 1, newWorld: 3 });
  });
  it('a Knight moves the robber or the pirate', () => {
    const s = game('fourIslands', 3); s.phase = 'action'; s.players[0]!.development = ['knight'];
    expect(applyAction(s, 'p0', { type: 'playDevelopment', card: 'knight' }).phase).toBe('robber');
  });
  it('Pirate Islands: a Knight waits for a ship to convert, and another line makes a route detour instead of blocking it', () => {
    const random = seededRandom(3); let s = game('pirateIslands', 3, 3);
    while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
    s = { ...s, phase: 'action' };
    const me = s.players[s.turn]!; const pirates = seaState(s).extra.pirates as { mainRegion: string; warships: Record<string, string[]> };
    const western = (e: string) => !s.board.edges[e]!.hexes.some(h => seaState(s).regions[h] === pirates.mainRegion);
    const knight: Action = { type: 'playDevelopment', card: 'knight' };
    me.development = ['knight']; me.newDevelopment = [];
    // No western ship yet: the card stays in hand.
    expect(legalActions(s, me.id)).not.toContainEqual(knight);
    expect(() => applyAction(s, me.id, knight, random)).toThrow();
    // Grow the route around the main island until a western edge opens up.
    for (let i = 0; i < 20 && !legalShipEdges(s, me).some(western); i++) me.pieces.ships = [...(me.pieces.ships ?? []), legalShipEdges(s, me)[0]!];
    const first = legalShipEdges(s, me).filter(western);
    expect(first.length).toBeGreaterThan(0);
    me.pieces.ships = [...me.pieces.ships!, first[0]!];
    const next = legalShipEdges(s, me).filter(western);
    expect(next.length).toBeGreaterThan(0);
    // Another player's ships on every shortest next step leave a longer, legal detour.
    const other = s.players.find(p => p.id !== me.id)!;
    other.pieces.ships = [...(other.pieces.ships ?? []), ...next];
    const detour = legalShipEdges(s, me).filter(western);
    expect(detour.length).toBeGreaterThan(0);
    expect(detour.some(e => next.includes(e))).toBe(false);
    expect(legalActions(s, me.id)).toContainEqual(knight);
    const after = applyAction(s, me.id, knight, random);
    expect((seaState(after).extra.pirates as typeof pirates).warships[me.id]).toEqual([first[0]]); expect(after.phase).toBe('action'); // and nobody moves a robber
  });
  it('Cloth for Catan: the pirate may take a cloth instead of a card, and five empty villages end the game', () => {
    const s = game('clothForCatan', 3); const [me, other] = s.players; s.turn = 0;
    const cloth = seaState(s).extra.cloth as ClothState; const spare = 3;
    const hex = Object.values(s.board.hexes).find(h => h.terrain === 'sea' && h.id !== seaState(s).pirate)!.id;
    other!.pieces.ships = [Object.values(s.board.edges).find(e => e.hexes.includes(hex))!.id];
    cloth.relations[me!.id] = [cloth.villages[0]!.id]; cloth.held[other!.id] = spare; other!.hand = { ...other!.hand, ore: 0 };
    const rob = (take: string): Action => ({ type: 'extension', module: 'seafarers', command: 'movePirate', payload: { hex, victim: other!.id, take } });
    const robbed = applyAction({ ...s, phase: 'robber' }, me!.id, rob('cloth'), seededRandom(1));
    expect((seaState(robbed).extra.cloth as ClothState).held).toEqual({ [me!.id]: 1, [other!.id]: spare - 1 });
    const poor = structuredClone(s); (seaState(poor).extra.cloth as ClothState).held = {}; poor.players[1]!.hand.ore = 1;
    expect(() => applyAction({ ...poor, phase: 'robber' }, me!.id, rob('cloth'), seededRandom(1))).toThrow('No cloth to take');

    for (const village of cloth.villages.slice(0, CLOTH_RULES.emptyVillagesToEnd - 1)) village.cloth = 0;
    const end = (state: typeof s) => applyAction({ ...state, phase: 'action' }, me!.id, { type: 'endTurn' }, seededRandom(1));
    expect(end(s).phase).not.toBe('finished');
    cloth.villages[CLOTH_RULES.emptyVillagesToEnd - 1]!.cloth = 0;
    expect(end(s)).toMatchObject({ phase: 'finished', winner: other!.id });
  });
  it('gold hexes let a settlement choose one resource and a city two', () => {
    const s = game('headingForNewShores', 3); const [a, b] = s.players;
    const gold = Object.values(s.board.hexes).find(h => h.terrain === 'gold' && h.number)!;
    a!.settlements = [gold.vertices[0]!]; b!.cities = [gold.vertices[2]!];
    const dice = [Math.min(6, gold.number! - 1), Math.max(1, gold.number! - 6)];
    const rolled = applyAction({ ...s, phase: 'roll', turn: 0 }, a!.id, { type: 'roll', dice });
    expect(rolled.pending.map(d => [d.kind, d.player, d.count])).toEqual([['gold', a!.id, 1], ['gold', b!.id, 2]]);
    expectOffersAccepted(rolled); // each player may answer first, for their own count
  });
  it('Pirate Islands: the pirate fleet leaves once the last fortress is recaptured', () => {
    const s = game('pirateIslands', 3); s.turn = 0; const me = s.players[0]!;
    const pirates = seaState(s).extra.pirates as PirateState; const mine = pirates.fortresses[pirates.colors[me.id]!]!;
    for (const f of Object.values(pirates.fortresses)) if (f !== mine) f.owner = 'p1';
    mine.lairs = 1; me.pieces.ships = [s.board.vertices[mine.vertex]!.edges[0]!];
    const fight = (warships?: string[]) => { if (warships) pirates.warships[me.id] = warships; return applyAction({ ...s, phase: 'action' }, me.id, { type: 'endTurn' }, { int: () => 0 }); };
    delete pirates.warships[me.id]; const lost = fight();
    expect(lost.players[0]!.pieces.ships).toEqual([]); expect(seaState(lost).pirate).toBeTruthy();
    const tied = fight([me.pieces.ships[0]!]); expect((seaState(tied).extra.pirates as PirateState).warships[me.id]).toEqual([]);
    const won = fight([me.pieces.ships[0]!, me.pieces.ships[0]!]);
    expect(won.players[0]!.settlements).toContain(mine.vertex); expect(seaState(won).pirate).toBeNull();
    // The west stays closed to new settlements even then; the main island stays open.
    const west = s.board.edges[me.pieces.ships[0]!]!, main = Object.values(s.board.vertices).find(v => v.hexes.some(h => seaState(s).regions[h] === pirates.mainRegion))!.id;
    expect([west.a, west.b, main].map(v => hooksFor(won).vertexAllowed(won, v, me.id))).toEqual([false, false, true]);
    const rolled = applyAction({ ...won, phase: 'roll' }, won.players[won.turn]!.id, { type: 'roll', dice: [1, 2] }); expect(seaState(rolled).pirate).toBeNull();
  });
  it('Pirate Islands: recapturing the fortress at the end of the turn wins, given enough points', () => {
    const s = game('pirateIslands', 3); s.phase = 'action'; s.turn = 0; const me = s.players[0]!;
    const pirates = seaState(s).extra.pirates as PirateState; const mine = pirates.fortresses[pirates.colors[me.id]!]!;
    mine.lairs = 1; me.pieces.ships = [...me.pieces.ships!, s.board.vertices[mine.vertex]!.edges[0]!]; pirates.warships[me.id] = [...me.pieces.ships];
    const end = (points: number, die: number) => { seaState(s).vpTokens[me.id] = points; return applyAction(s, me.id, { type: 'endTurn' }, { int: () => die - 1 }); };
    const won = end(8, 1); expect([won.phase, won.winner, won.turn]).toEqual(['finished', me.id, 0]); expect(won.players[0]!.victoryPoints).toBe(10);
    const short = end(7, 1); expect([short.phase, short.winner, short.turn]).toEqual(['roll', undefined, 1]); // the fortress, but only 9 points
    const lost = end(20, 6); expect([lost.phase, lost.winner, lost.turn]).toEqual(['roll', undefined, 1]); // the points, but no fortress
  });
  it('Pirate Islands: a fortress walled in by rival ships cannot be sailed to', () => {
    const s = game('pirateIslands', 3); s.phase = 'action'; s.turn = 0; const [me, rival] = s.players; const pirates = seaState(s).extra.pirates as PirateState;
    const onMain = (v: string) => s.board.vertices[v]!.hexes.some(h => seaState(s).regions[h] === pirates.mainRegion);
    me!.settlements = Object.keys(s.board.vertices).filter(onMain); // so that a line may start anywhere along the coast
    const west = () => legalShipEdges(s, me!).filter(id => !onMain(s.board.edges[id]!.a) || !onMain(s.board.edges[id]!.b));
    expect(west()).not.toEqual([]);
    for (const spot of [pirates.fortresses[pirates.colors[me!.id]!]!.vertex, pirates.beachheads[pirates.colors[me!.id]!]!]) rival!.pieces.ships = [...rival!.pieces.ships ?? [], ...s.board.vertices[spot]!.edges];
    expect(west()).toEqual([]);
  });
  it('The Forgotten Tribe: a port token goes to the coast of the player who sails to it', () => {
    const s = game('forgottenTribe', 3); s.phase = 'action'; s.turn = 0; const me = s.players[0]!;
    const token = seaState(s).tokens.find(t => t.port === 'any')!.edge; const { a, b } = s.board.edges[token]!;
    me.pieces.ships = [s.board.vertices[a]!.edges.find(e => e !== token)!];
    const coast = Object.values(s.board.vertices).find(v => v.id !== a && v.id !== b && v.hexes.length === 3 && v.hexes.some(h => s.board.hexes[h]!.terrain === 'sea') && v.hexes.some(h => seaState(s).regions[h]))!; me.settlements = [coast.id];
    for (const r of ['lumber', 'wool']) { me.hand[r] = 1; s.bank[r]!--; }
    const t = applyAction(s, me.id, { type: 'extension', module: 'seafarers', command: 'buildShip', payload: { edge: token } });
    expect(seaState(t).tokens.some(x => x.edge === token)).toBe(false); expect(t.board.vertices[coast.id]!.port).toBe('any'); expect(t.log.at(-1)!.text).toContain('3:1 port');
  });
  it('has no map for a table size the scenario does not support', () => {
    expect(() => scenarioMapBlueprint('pirateIslands', 5, 1)).toThrow('No pirateIslands map for 5 players');
  });
  it.each([['headingForNewShores', 2, '2 extra points.', 'p0', 2], ['newWorld', 1, '1 extra point.', undefined, 0]] as const)('%s pays the island bonus once per new island', (scenario, BONUS, wording, longest, LONGEST) => {
    const s = game(scenario, 3); s.phase = 'action'; s.turn = 0; const me = s.players[0]!; const { regions } = seaState(s);
    const sizes = Object.values(regions).reduce<Record<string, number>>((n, r) => ({ ...n, [r]: (n[r] ?? 0) + 1 }), {}); const main = Object.keys(sizes).sort((a, b) => sizes[b]! - sizes[a]!)[0]!;
    const island = Object.values(regions).find(r => String(r) !== main)!;
    const corners = Object.values(s.board.vertices).filter(v => v.hexes.some(h => regions[h] === island)).map(v => v.id);
    me.pieces.ships = Object.values(s.board.edges).filter(e => corners.includes(e.a) && corners.includes(e.b) && e.hexes.some(h => s.board.hexes[h]!.terrain === 'sea')).map(e => e.id);
    for (const r of ['brick', 'lumber', 'wool', 'grain']) { me.hand[r] = 2; s.bank[r]! -= 2; }
    const settle = (g: typeof s) => applyAction(g, me.id, legalActions(g, me.id).find(a => a.type === 'placeSettlement' && corners.includes(a.vertex))!);
    // The ships also make the longest route on the larger island.
    const first = settle(s); expect(first.log.some(l => l.text.endsWith(wording))).toBe(true); expect(first.longestRoad).toBe(longest); expect(first.players[0]!.victoryPoints).toBe(1 + BONUS + LONGEST);
    const second = settle(first); expect(second.players[0]!.victoryPoints).toBe(2 + BONUS + LONGEST);
  });
  it('Wonders of Catan: enough points win only with the highest wonder', () => {
    const s = game('wondersOfCatan', 3); const me = s.players[0]!; const { levels } = seaState(s).extra.wonders as { levels: Record<string, number> };
    const wins = (points: number, mine: number, theirs: number) => { me.victoryPoints = points; levels.p0 = mine; levels.p1 = theirs; return hooksFor(s).winCheck(s, me); };
    expect([wins(s.targetScore, 2, 1), wins(s.targetScore, 2, 2), wins(s.targetScore - 1, 2, 1), wins(0, WONDER_RULES.levels, 0)]).toEqual([true, false, false, true]);
  });
  it('rejects ship moves that are not legal and counts the route across roads and ships', () => {
    let s = game('headingForNewShores', 3);
    const me = s.players[s.turn]!;
    expect(() => applyAction(s, me.id, { type: 'extension', module: 'seafarers', command: 'moveShip', payload: { from: 'nope', to: 'nada' } })).toThrow();
    // A simple path of 6 edges: the first 3 are roads, the rest ships, joined at one settlement.
    const board = s.board; const walk: string[] = [];
    const extend = (v: string, seen: Set<string>): boolean => {
      if (walk.length === 6) return true;
      for (const id of board.vertices[v]!.edges) {
        const e = board.edges[id]!; const w = e.a === v ? e.b : e.a;
        if (seen.has(w)) continue;
        walk.push(id); seen.add(w);
        if (extend(w, seen)) return true;
        walk.pop(); seen.delete(w);
      }
      return false;
    };
    const start = Object.keys(board.vertices)[0]!;
    expect(extend(start, new Set([start]))).toBe(true);
    const joint = board.edges[walk[2]!]!.a === board.edges[walk[3]!]!.a || board.edges[walk[2]!]!.a === board.edges[walk[3]!]!.b ? board.edges[walk[2]!]!.a : board.edges[walk[2]!]!.b;
    me.roads = walk.slice(0, 3); me.pieces.ships = walk.slice(3);
    me.settlements = [joint];
    expect(roadLength(s, me)).toBe(6);
    me.settlements = [];
    expect(roadLength(s, me)).toBeLessThan(6);
  });
});

describe('ship lines', () => {
  const ends = (s: GameState, e: string) => [s.board.edges[e]!.a, s.board.edges[e]!.b];
  it('moves a loose ship off a line between two buildings, but no ship of the line', () => {
    const s = game('headingForNewShores', 3); s.phase = 'action'; s.turn = 0; const me = s.players[0]!; seaState(s).pirate = null;
    const open = Object.values(s.board.vertices).find(v => v.edges.length === 3 && v.edges.every(e => ends(s, e).every(x => s.board.vertices[x]!.hexes.every(h => s.board.hexes[h]!.terrain === 'sea'))))!;
    const [left, right, loose] = open.edges as [string, string, string]; const far = (e: string) => ends(s, e).find(v => v !== open.id)!;
    me.settlements = [far(left), far(right)]; me.pieces.ships = [left, right, loose];
    expect(movableShips(s, me)).toEqual([loose]);
    me.settlements = [far(left)]; expect(movableShips(s, me).sort()).toEqual([right, loose].sort());
  });

  /** Pirate Islands after setup, with nobody's ships and roads in the way. */
  function pirates(players = 3, seed = 3, who = 0) {
    const random = seededRandom(seed); let s = game('pirateIslands', players, seed);
    while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
    s = { ...structuredClone(s), phase: 'action', turn: who }; const me = s.players[who], rival = s.players[(who + 1) % players]; const state = seaState(s).extra.pirates as PirateState; seaState(s).pirate = null;
    for (const p of s.players) { p.pieces.ships = []; p.roads = []; }
    const onMain = (v: string) => s.board.vertices[v]!.hexes.some(h => seaState(s).regions[h] === state.mainRegion);
    const western = (e: string) => !s.board.edges[e]!.hexes.some(h => seaState(s).regions[h] === state.mainRegion);
    const west = () => legalShipEdges(s, me!).filter(western);
    /** Sails west by the first way offered, along the coast first where the line has to. */
    const sail = (steps: number) => { for (let i = 0; i < steps; i++) { const next = west()[0] ?? (me!.pieces.ships!.some(western) ? undefined : legalShipEdges(s, me!)[0]); if (!next) break; me!.pieces.ships = [...me!.pieces.ships!, next]; } };
    return { s, me: me!, rival: rival!, state, onMain, western, west, sail, goal: state.beachheads[state.colors[me!.id]!]!, fortress: state.fortresses[state.colors[me!.id]!]!.vertex };
  }
  it('Pirate Islands: a line starts only on the shortest way from its owner’s buildings', () => {
    const { s, me, west, onMain } = pirates(); const coast = Object.keys(s.board.vertices).filter(onMain); const home = me.settlements;
    me.settlements = coast; const all = west(); expect(all.length).toBeGreaterThan(0);
    // From the shortest start any longer one is refused, although a building stands there too.
    const reachable = coast.filter(v => { me.settlements = [v]; return west().length > 0; }); me.settlements = coast;
    expect(new Set(west().flatMap(e => ends(s, e)).filter(onMain)).size).toBeLessThan(reachable.length); me.settlements = home;
  });
  it('Pirate Islands: a line sails on to its beachhead and fortress without coming back to the main island', () => {
    const { s, me, western, onMain, sail, goal, fortress } = pirates(); sail(30);
    const line = me.pieces.ships!.filter(western); const corners = line.flatMap(e => ends(s, e));
    expect(corners).toEqual(expect.arrayContaining([goal, fortress])); expect(corners.filter(onMain)).toHaveLength(1); expect(me.pieces.ships!.length).toBeLessThan(15);
    for (let i = 1; i < line.length; i++) expect(ends(s, line[i]!).some(v => ends(s, line[i - 1]!).includes(v))).toBe(true);
  });
  it('Pirate Islands: at every step a line goes around roads, past no rival line and never back to the coast', () => {
    const { s, me, rival, west, sail, onMain, fortress } = pirates(); while (!west().length) sail(1);
    const corners = () => new Set(me.pieces.ships!.flatMap(e => ends(s, e)));
    const nearby = () => { const near = new Set(west().flatMap(e => ends(s, e))); for (let i = 0; i < 2; i++) for (const v of [...near]) for (const e of s.board.vertices[v]!.edges) for (const x of ends(s, e)) near.add(x);
      return [...new Set([...near].flatMap(v => s.board.vertices[v]!.edges))].filter(e => !me.pieces.ships!.includes(e)); };
    for (let step = 0; !corners().has(fortress); step++) {
      expect(west().length, `step ${step}`).toBeGreaterThan(0);
      for (const theirs of nearby()) {
        const mine = corners(), ahead = () => west().flatMap(e => ends(s, e)).filter(v => !mine.has(v));
        rival.roads = [theirs]; expect(west()).not.toContain(theirs); if (step) expect(ahead().filter(onMain)).toEqual([]);
        rival.roads = []; rival.pieces.ships = [theirs]; if (step && !ends(s, theirs).some(onMain)) for (const v of ends(s, theirs)) expect(ahead()).not.toContain(v);
        rival.pieces.ships = [];
      }
      sail(1);
    }
  });
  it('Pirate Islands: a line that is shut in does not turn back to the main island', () => {
    const { s, me, rival, west, western, sail, onMain } = pirates(4, 1, 3); while (me.pieces.ships!.filter(western).length < 2) sail(1);
    const mine = new Set(me.pieces.ships!.flatMap(e => ends(s, e))); let shut = 0;
    const around = [...new Set(ends(s, me.pieces.ships!.at(-1)!).flatMap(v => s.board.vertices[v]!.edges).flatMap(e => ends(s, e)).flatMap(v => s.board.vertices[v]!.edges))].filter(e => !me.pieces.ships!.includes(e));
    for (const a of around) for (const b of around) { rival.roads = [a, b]; const ahead = west().flatMap(e => ends(s, e)).filter(v => !mine.has(v)); expect(ahead.filter(onMain)).toEqual([]); if (!ahead.length) shut++; }
    expect(shut).toBeGreaterThan(0);
  });
  it('Pirate Islands: a lost battle sinks the ships nearest the fortress, also when the first ship was moved into the line last', () => {
    const { s, me, western, sail, state } = pirates(); sail(30); const line = me.pieces.ships!.filter(western); const last = line.at(-1)!;
    const coastal = (e: string) => s.board.edges[e]!.hexes.some(h => s.board.hexes[h]!.terrain === 'sea') && !me.pieces.ships!.includes(e);
    const spare = me.settlements.flatMap(v => s.board.vertices[v]!.edges).find(coastal)!;
    me.pieces.ships = [spare, ...me.pieces.ships!.filter(e => e !== last)]; expect(movableShips(s, me)).toContain(spare);
    const moved = applyAction(s, me.id, { type: 'extension', module: 'seafarers', command: 'moveShip', payload: { from: spare, to: last } });
    expect(moved.players[0]!.pieces.ships!.at(-1)).toBe(last);
    const lost = applyAction(moved, me.id, { type: 'endTurn' }, { int: () => 5 }); expect(state.warships[me.id] ?? []).toEqual([]);
    expect(lost.players[0]!.pieces.ships!.filter(western)).toEqual(line.slice(0, -2));
  });
});
it('waits for the choice of a gold field card before anything else', () => {
  const s = game('headingForNewShores', 3); s.phase = 'action'; s.turn = 0; s.pending = [{ id: 1, kind: 'gold', player: 'p1', count: 1 }];
  expect(legalActions(s, 'p0')).toEqual([]); expect(() => applyAction(s, 'p0', { type: 'endTurn' })).toThrow('Choose gold resources first');
  const chosen = applyAction(s, 'p1', pick(legalActions(s, 'p1'), seededRandom(1))); expect(applyAction(chosen, 'p0', { type: 'endTurn' }).turn).toBe(1);
});
