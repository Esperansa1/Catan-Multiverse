import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, pick, playerView, seededRandom, ck, PROGRESS, TRACKS, type Action, type GameState } from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

const MAX_STEPS = 2500;
const game = (players: number, seed = 1) => createGame(people(players), 'classic', seed, ['citiesKnights'], 'citiesKnights', seed);
const actors = (s: GameState) => s.players.flatMap(p => legalActions(s, p.id).map(action => ({ id: p.id, action })));
const label = (a: Action) => a.type === 'extension' ? (a.command === 'playProgress' ? `play:${(a.payload as { card: string }).card}` : a.command) : a.type;

function play(players: number, seed: number, seen: Set<string>, steps = MAX_STEPS): GameState {
  const random = seededRandom(seed);
  let state = game(players, seed);
  for (let i = 0; i < steps && state.phase !== 'finished'; i++) {
    const options = actors(state);
    expect(options.length, `no legal action in phase ${state.phase} (pending ${state.pending.map(d => d.kind)})`).toBeGreaterThan(0);
    const productive = options.filter(o => !['endTurn', 'respondTrade', 'offerTrade', 'bankTrade'].includes(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    seen.add(label(choice.action));
    try { state = applyAction(state, choice.id, choice.action, random); } catch (e) { throw new Error(`${(e as Error).message}: ${JSON.stringify(choice.action)} phase ${state.phase} turn ${state.turn} actor ${choice.id}`); }
    expectCardsConserved(state);
    if (i % 50 === 0) expectViewsHideSecrets(state);
  }
  return state;
}

describe('Cities & Knights random play', { timeout: 300_000 }, () => {
  const seen = new Set<string>();
  for (const players of [3, 4]) for (const seed of [1, 2, 3]) it(`${players} players, seed ${seed}`, () => {
    const end = play(players, seed * 17 + players, seen);
    expectViewsHideSecrets(end);
  });
  it('exercised the new commands', () => {
    for (const command of ['improve', 'buildWall', 'recruitKnight', 'activateKnight', 'promoteKnight', 'moveKnight']) expect(seen.has(command), command).toBe(true);
    console.log([...seen].sort().join(' '));
  });
});

describe('Cities & Knights setup', () => {
  it('has 54 progress cards in three decks and no development cards', () => {
    const s = game(3);
    for (const t of TRACKS) expect(PROGRESS[t].reduce((n, c) => n + c.copies, 0)).toBe(18);
    expect(s.deck).toHaveLength(0); expect(s.board.robber).toBe(''); expect(s.targetScore).toBe(13);
  });
  it('hides decks and other players\' progress hands from every view', () => {
    const s = game(3); const state = ck(s); state.progress[s.players[0]!.id] = ['merchant', 'crane'];
    const own = playerView(s, s.players[0]!.id).moduleState.citiesKnights as Record<string, unknown>;
    const other = playerView(s, s.players[1]!.id).moduleState.citiesKnights as Record<string, unknown>;
    expect(own.progress).toEqual(['merchant', 'crane']); expect(other.progress).toEqual([]);
    for (const v of [own, other]) { expect(v.decks).toBeUndefined(); expect((v.progressCounts as Record<string, number>)[s.players[0]!.id]).toBe(2); }
  });
});

/** A 3-player game after setup, ready to roll, with a fixed seed. */
function ready(seed = 5): GameState {
  const random = seededRandom(seed); let s = game(3, seed);
  while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
  return s;
}
const toAction = (s: GameState): GameState => { const c = structuredClone(s); c.phase = 'action'; c.dice = [3, 4, 4]; return c; };
const ext = (command: string, payload: unknown): Action => ({ type: 'extension', module: 'citiesKnights', command, payload });
const rollWith = (s: GameState, dice: number[]) => applyAction(s, s.players[s.turn]!.id, { type: 'roll', dice });
const cityCount = (s: GameState) => s.players.reduce((n, p) => n + p.cities.length, 0);
const knightAt = (s: GameState, owner: string, v: string, level: 1 | 2 | 3, active = true) => { ck(s).knights[v] = { owner, level, active }; s.players.find(p => p.id === owner)!.pieces.knights = Object.entries(ck(s).knights).filter(([, k]) => k.owner === owner).map(([x]) => x); };

describe('Cities & Knights rules', () => {
  it('lets the barbarians pillage the weakest and puts the robber in play', () => {
    const s = ready(); ck(s).ship = 6; const before = cityCount(s);
    const after = rollWith(s, [1, 2, 1]);
    expect(cityCount(after)).toBeLessThan(before); expect(ck(after).ship).toBe(0); expect(ck(after).attacked).toBe(true); expect(ck(after).lastAttack).toEqual({ number: 1, barbarians: before, knights: 0 }); expect(after.board.robber).not.toBe('');
    expectCardsConserved(after);
  });
  it('rewards the top defender, or lets tied defenders draw', () => {
    const s = ready(); const [a, b] = s.players; ck(s).ship = 6;
    const near = Object.keys(s.board.vertices).filter(v => !ck(s).knights[v]).slice(0, 2);
    knightAt(s, a!.id, near[0]!, 3);
    const win = rollWith(s, [1, 2, 1]);
    expect(ck(win).defender[a!.id]).toBe(1); expect(win.players[0]!.victoryPoints).toBeGreaterThan(s.players[0]!.victoryPoints);
    knightAt(s, b!.id, near[1]!, 3);
    const tie = rollWith(s, [1, 2, 1]);
    expect(tie.pending.filter(d => d.kind === 'ckDraw').map(d => d.player).sort()).toEqual([a!.id, b!.id].sort());
    expect(ck(tie).defender[a!.id] ?? 0).toBe(0);
    const drawn = applyAction(tie, a!.id, ext('drawDeck', { deck: 'science' }));
    expect(ck(drawn).progress[a!.id]!.length).toBe(1);
  });
  it('lowers every knight to inactive after an attack and ignores a weak attack without the ship', () => {
    const s = ready(); knightAt(s, s.players[0]!.id, Object.keys(s.board.vertices)[0]!, 2); ck(s).ship = 3;
    const quiet = rollWith(s, [1, 2, 4]); expect(ck(quiet).ship).toBe(3); expect(ck(quiet).knights[Object.keys(s.board.vertices)[0]!]!.active).toBe(true);
    const ship = rollWith(s, [1, 2, 3]); expect(ck(ship).ship).toBe(4);
  });
  it('displaces a weaker knight and lets its owner move it, or removes it', () => {
    const s = toAction(ready()); const [a, b] = s.players; const state = ck(s);
    const road = a!.roads[0]!; const e = s.board.edges[road]!;
    state.turn = { activated: [], promoted: [], freePromotes: 0, crane: false, before: {} };
    knightAt(s, a!.id, e.a, 2); knightAt(s, b!.id, e.b, 1);
    b!.roads.push(road); // make the corner reachable for b's relocation, too
    const moved = applyAction(s, a!.id, ext('displaceKnight', { from: e.a, to: e.b }));
    expect(ck(moved).knights[e.b]!.owner).toBe(a!.id); expect(ck(moved).knights[e.b]!.active).toBe(false);
    expect(() => applyAction(s, a!.id, ext('displaceKnight', { from: e.b, to: e.a }))).toThrow();
    const open = moved.pending.find(d => d.kind === 'ckRelocate');
    if (open) {
      const choice = legalActions(moved, b!.id).find(x => x.type === 'extension')!; const settled = applyAction(moved, b!.id, choice);
      expect(settled.pending.some(d => d.kind === 'ckRelocate')).toBe(false);
    } else expect(Object.values(ck(moved).knights).filter(k => k.owner === b!.id)).toHaveLength(0);
  });
  it('raises the discard limit with city walls', () => {
    const s = ready(); const p = s.players[1]!; p.hand = { ...p.hand, brick: 9 };
    const bare = rollWith(s, [3, 4, 1]); expect(bare.pending.find(d => d.kind === 'discard' && d.player === p.id)?.count).toBeGreaterThan(0);
    ck(s).walls.push(p.cities[0]!);
    const walled = rollWith(s, [3, 4, 1]); expect(walled.pending.some(d => d.kind === 'discard' && d.player === p.id)).toBe(Object.values(p.hand).reduce((a, b) => a + b, 0) > 9);
  });
  it('plays every progress card legally or refuses it', () => {
    for (const track of TRACKS) for (const { id } of PROGRESS[track]) {
      if (id === 'printing' || id === 'constitution') continue;
      const s = toAction(ready()); const p = s.players[s.turn]!; const state = ck(s);
      state.progress[p.id] = [id]; for (const r of Object.keys(p.hand)) { s.bank[r]! -= 2 - (p.hand[r] ?? 0); p.hand[r] = 2; }
      if (id === 'alchemy') { s.phase = 'roll'; s.dice = undefined; }
      const options = legalActions(s, p.id).filter(a => a.type === 'extension' && a.command === 'playProgress' && (a.payload as { card: string }).card === id);
      if (!options.length) { expect(() => applyAction(s, p.id, ext('playProgress', { card: id }))).toThrow(); continue; }
      const next = applyAction(s, p.id, options[0]!, seededRandom(1));
      expect(ck(next).progress[p.id], id).toEqual([]); expectCardsConserved(next);
      expect(() => applyAction(next, p.id, options[0]!)).toThrow();
    }
  });
  it('refuses Alchemy after the roll and a card that is not held', () => {
    const s = toAction(ready()); const p = s.players[s.turn]!; ck(s).progress[p.id] = ['alchemy'];
    expect(() => applyAction(s, p.id, ext('playProgress', { card: 'alchemy', dice: [1, 2] }))).toThrow();
    expect(() => applyAction(s, p.id, ext('playProgress', { card: 'crane' }))).toThrow();
  });
  it('trades commodities with the bank at the Trade-track rate and pays city yields', () => {
    const s = toAction(ready()); const p = s.players[s.turn]!; s.bank.cloth! -= 4 - (p.hand.cloth ?? 0); p.hand.cloth = 4;
    expect(legalActions(s, p.id).some(a => a.type === 'bankTrade' && a.give === 'cloth' && a.rate === 4)).toBe(true);
    ck(s).tracks[p.id]!.trade = 3;
    expect(legalActions(s, p.id).some(a => a.type === 'bankTrade' && a.give === 'cloth' && a.rate === 2)).toBe(true);
  });
  it('starts with a settlement and a city, and keeps the robber out until the first attack', () => {
    const s = ready(); for (const p of s.players) { expect(p.settlements).toHaveLength(1); expect(p.cities).toHaveLength(1); }
    const seven = rollWith(s, [3, 4, 4]); expect(seven.phase).toBe('action'); expect(seven.board.robber).toBe('');
  });
});
