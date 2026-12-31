import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, parseAction, pick, playerView, resolveExpiry, seededRandom, stampDeadlines, ck, PROGRESS, TRACKS, type Action, type GameState } from '../src/index.js';
import { expectCardsConserved, people } from './helpers.js';

const game = (players: number, seed = 1) => createGame(people(players), 'classic', seed, ['citiesKnights'], 'citiesKnights', seed);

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
  it('lets Intrigue drive a knight off, and its owner move it along their roads, or lose it when no corner is free', () => {
    const s = toAction(ready()); const [a, b] = s.players; s.turn = 0; ck(s).progress[a!.id] = ['intrigue'];
    const free = (v: string) => !s.players.some(p => p.settlements.includes(v) || p.cities.includes(v));
    const first = Object.values(s.board.edges).find(e => free(e.a) && free(e.b) && s.board.vertices[e.b]!.edges.length > 1)!;
    knightAt(s, b!.id, first.a, 2); a!.roads.push(first.id); b!.roads.push(first.id);
    expect(() => applyAction(s, a!.id, ext('playProgress', { card: 'intrigue', vertex: first.b }))).toThrow();
    const hit = applyAction(s, a!.id, ext('playProgress', { card: 'intrigue', vertex: first.a }));
    expect(ck(hit).knights).toEqual({}); expect(hit.pending.map(d => [d.kind, d.player])).toEqual([['ckRelocate', b!.id]]);
    expect(legalActions(hit, b!.id)).toContainEqual(ext('relocate', { to: first.b }));
    expect(() => applyAction(hit, b!.id, ext('relocate', { to: first.a }))).toThrow();
    const moved = applyAction(hit, b!.id, ext('relocate', { to: first.b }));
    expect(ck(moved).knights).toEqual({ [first.b]: { owner: b!.id, level: 2, active: true } }); expect(moved.pending).toEqual([]);
    expect(() => applyAction(hit, b!.id, ext('relocate', { remove: true }))).toThrow('still has a corner');
    hit.players[1]!.roads = []; expect(legalActions(hit, b!.id)).toEqual([ext('relocate', { remove: true })]);
    const removed = applyAction(hit, b!.id, ext('relocate', { remove: true })); expect(ck(removed).knights).toEqual({}); expect(removed.pending).toEqual([]);
  });
  it('makes a player with too many progress cards discard, on their turn or when drawing on another\'s', () => {
    const s = toAction(ready()); const [a, b] = s.players; s.turn = 0; const five = ['merchant', 'crane', 'mining', 'irrigation', 'smithing'];
    ck(s).progress[a!.id] = [...five]; ck(s).progress[b!.id] = [...five]; ck(s).progress[a!.id]!.push('roadBuilding');
    const over = applyAction(s, a!.id, ext('playProgress', { card: 'roadBuilding' })); expect(over.freeRoads).toBe(2);
    expect(over.pending.map(d => [d.kind, d.player, d.count])).toEqual([['ckProgDiscard', b!.id, 1]]); // the player on turn may wait
    expect(legalActions(over, b!.id)).toEqual(five.map(card => ext('discardProgress', { card })));
    expect(() => applyAction(over, b!.id, ext('discardProgress', { card: 'alchemy' }))).toThrow();
    const theirs = applyAction(over, b!.id, ext('discardProgress', { card: 'crane' }));
    expect(ck(theirs).progress[b!.id]).toEqual(five.filter(c => c !== 'crane')); expect(theirs.pending).toEqual([]);
    expect(ck(theirs).decks.science.at(-1)).toBe('crane');
    expect(legalActions(theirs, a!.id)).toContainEqual(ext('discardProgress', { card: 'merchant' }));
    const own = applyAction(theirs, a!.id, ext('discardProgress', { card: 'merchant' })); expect(ck(own).progress[a!.id]).toHaveLength(4);
    expect(() => applyAction(own, a!.id, ext('discardProgress', { card: 'crane' }))).toThrow(); // within the limit again
  });
  it('lets Taxation move the robber and steal a card, and Sabotage cost half a hand', () => {
    const s = toAction(ready()); const [a, b, c] = s.players; s.turn = 0; ck(s).attacked = true; ck(s).progress[a!.id] = ['taxation', 'sabotage'];
    for (const p of s.players) for (const [id, n] of Object.entries(p.hand)) { s.bank[id]! += n; p.hand[id] = 0; }
    b!.hand.ore = 7; s.bank.ore! -= 7; b!.victoryPoints = a!.victoryPoints + 1;
    const hex = s.board.vertices[b!.cities[0]!]!.hexes.find(h => s.board.robber !== h)!;
    const taxed = applyAction(s, a!.id, ext('playProgress', { card: 'taxation', hex }), seededRandom(1));
    expect(taxed.board.robber).toBe(hex); expect([taxed.players[0]!.hand.ore, taxed.players[1]!.hand.ore, taxed.players[2]!.hand.ore]).toEqual([1, 6, c!.hand.ore]);
    const sabotaged = applyAction(taxed, a!.id, ext('playProgress', { card: 'sabotage' }));
    expect(sabotaged.pending.map(d => [d.kind, d.player, d.count])).toEqual([['ckCards', b!.id, 3]]);
    expect(legalActions(sabotaged, b!.id)).toEqual([ext('giveCards', { cards: { ore: 3 } })]);
    const paid = applyAction(sabotaged, b!.id, ext('giveCards', { cards: { ore: 3 } })); expect(paid.players[1]!.hand.ore).toBe(3); expectCardsConserved(paid);
    const two = structuredClone(taxed); Object.assign(two.players[1]!.hand, { ore: 1, wool: 1 }); // half of two cards: either one
    expect(legalActions(applyAction(two, a!.id, ext('playProgress', { card: 'sabotage' })), b!.id)).toEqual(expect.arrayContaining([ext('giveCards', { cards: { ore: 1 } }), ext('giveCards', { cards: { wool: 1 } })]));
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
    expect(() => applyAction(s, p.id, ext('playProgress', { card: 'alchemy', red: 1, yellow: 2 }))).toThrow();
    expect(() => applyAction(s, p.id, ext('playProgress', { card: 'crane' }))).toThrow();
  });
  it('lets Alchemy choose which die is red, and only faces a die has', () => {
    const s = ready(); s.turn = 0; ck(s).progress.p0 = ['alchemy']; ck(s).tracks.p0!.science = 1;
    const play = (red: unknown, yellow: unknown) => parseAction(ext('playProgress', { card: 'alchemy', red, yellow }), s);
    for (const [red, yellow, drawn] of [[2, 5, 1], [5, 2, 0]] as const) {
      const set = applyAction(s, 'p0', play(red, yellow));
      const rolled = applyAction(set, 'p0', { type: 'roll' }, { int: () => 5 }); // the event die shows science
      expect(rolled.dice).toEqual([yellow, red, 6]); expect(ck(rolled).progress.p0).toHaveLength(drawn);
    }
    for (const bad of [0, 7, 1.5, '3']) expect(() => play(bad, 1)).toThrow();
    expect(() => applyAction(s, 'p0', play(3, undefined))).toThrow();
  });
  it('adds up free roads and free promotions of several cards, as far as the supply goes', () => {
    const s = toAction(ready()); s.turn = 0; const p = s.players[0]!; const v = p.settlements[0]!;
    ck(s).turn = { activated: [], promoted: [], freePromotes: 0, crane: false, before: {} };
    ck(s).progress.p0 = ['roadBuilding', 'roadBuilding', 'diplomacy', 'smithing', 'smithing']; knightAt(s, 'p0', v, 1);
    const play = (from: GameState, card: string, rest = {}) => applyAction(from, 'p0', ext('playProgress', { card, ...rest }));
    const two = play(play(s, 'roadBuilding'), 'roadBuilding'); expect(two.freeRoads).toBe(4);
    expect(play(two, 'diplomacy', { edge: p.roads[0] }).freeRoads).toBe(5);
    expect(ck(play(play(s, 'smithing'), 'smithing')).turn.freePromotes).toBe(4);
    p.roads.push(...Object.keys(s.board.edges).filter(e => !p.roads.includes(e)).slice(0, 12 - p.roads.length));
    expect(play(play(s, 'roadBuilding'), 'roadBuilding').freeRoads).toBe(3);
  });
  it('settles a 7 that also brings progress cards, by hand in any order and by the timer', () => {
    const s = ready(); s.timers = { turnMs: 60_000, decisionMs: 30_000 }; s.turn = 0; ck(s).ship = 6;
    const free = Object.keys(s.board.vertices).filter(v => !s.players.some(p => p.settlements.includes(v) || p.cities.includes(v)));
    ['p1', 'p1', 'p2', 'p2'].forEach((id, i) => knightAt(s, id, free[i]!, 3));
    ck(s).progress.p1 = ['merchant', 'crane', 'wedding', 'mining']; // a full hand: one more card costs one
    for (const r of ['brick', 'wool', 'ore']) { s.players[1]!.hand[r] = 4; }
    const rolled = stampDeadlines(applyAction(s, 'p0', { type: 'roll', dice: [1, 6, 1] }), s, 0);
    expect(rolled.pending.map(d => `${d.kind} ${d.player}`)).toEqual(expect.arrayContaining(['ckDraw p1', 'ckDraw p2', 'discard p1']));
    for (let seed = 1; seed <= 20; seed++) {
      let t = resolveExpiry(rolled, 30_001, seededRandom(seed));
      if (t.pending.length) t = resolveExpiry(stampDeadlines(t, rolled, 30_001), 60_002, seededRandom(seed));
      expect(t.pending).toEqual([]); expect(t.phase).toBe('robber');
    }
    const discard = legalActions(rolled, 'p1').find(a => a.type === 'discard')!; expect(discard).toBeDefined();
    const paid = applyAction(rolled, 'p1', discard); expect(paid.pending.some(d => d.kind === 'discard')).toBe(false);
    expect(legalActions(paid, 'p0')).toEqual([]); // the robber still waits for the drawn cards
    const hex = Object.values(paid.board.hexes).find(h => h.id !== paid.board.robber)!.id;
    expect(() => applyAction(paid, 'p0', { type: 'moveRobber', hex })).toThrow('Resolve the pending decision first');
  });
  it('trades commodities with the bank at the Trade-track rate and pays city yields', () => {
    const s = toAction(ready()); const p = s.players[s.turn]!; s.bank.cloth! -= 4 - (p.hand.cloth ?? 0); p.hand.cloth = 4;
    expect(legalActions(s, p.id).some(a => a.type === 'bankTrade' && a.give === 'cloth' && a.rate === 4)).toBe(true);
    ck(s).tracks[p.id]!.trade = 3;
    expect(legalActions(s, p.id).some(a => a.type === 'bankTrade' && a.give === 'cloth' && a.rate === 2)).toBe(true);
  });
  it('gives a free resource at Science level 3 when the roll brings nothing', () => {
    const s = ready(); const p = s.players[1]!; ck(s).tracks[p.id]!.science = 3;
    s.board.robber = ''; for (const h of Object.values(s.board.hexes)) if (h.number === 5) h.number = 4;
    const rolled = rollWith(s, [2, 3, 1]); expect(rolled.pending.map(d => [d.kind, d.player])).toEqual([['ckFree', p.id]]);
    expect(legalActions(rolled, p.id)).toContainEqual(ext('freeResource', { resource: 'ore' }));
    expect(() => applyAction(rolled, p.id, ext('freeResource', { resource: 'cloth' }))).toThrow();
    const paid = applyAction(rolled, p.id, ext('freeResource', { resource: 'ore' }));
    expect(paid.players[1]!.hand.ore).toBe(p.hand.ore! + 1); expect(paid.pending).toEqual([]); expectCardsConserved(paid);
  });
  it('lets Treason take a knight away and place one that is no stronger', () => {
    const s = toAction(ready()); const [a, b] = s.players; s.turn = 0; ck(s).progress[a!.id] = ['treason'];
    const taken = Object.keys(s.board.vertices).find(v => s.board.vertices[v]!.edges.every(e => !a!.roads.includes(e)))!;
    knightAt(s, b!.id, taken, 2);
    let t = applyAction(s, a!.id, legalActions(s, a!.id).find(x => x.type === 'extension' && (x.payload as { card?: string }).card === 'treason')!);
    expect(legalActions(t, b!.id)).toEqual([ext('removeKnight', { vertex: taken })]);
    t = applyAction(t, b!.id, ext('removeKnight', { vertex: taken })); expect(ck(t).knights).toEqual({});
    const spot = (legalActions(t, a!.id).find(x => x.type === 'extension' && x.command === 'placeKnight') as { payload: { vertex: string } }).payload.vertex;
    expect(() => applyAction(t, a!.id, ext('placeKnight', { vertex: spot, level: 3 }))).toThrow();
    expect(() => applyAction(t, a!.id, ext('placeKnight', { vertex: taken, level: 1 }))).toThrow();
    const placed = applyAction(t, a!.id, ext('placeKnight', { vertex: spot, level: 2 }));
    expect(ck(placed).knights).toEqual({ [spot]: { owner: a!.id, level: 2, active: true } }); expect(placed.pending).toEqual([]);
  });
  it('gives an unclaimed metropolis at level 5', () => {
    const s = toAction(ready()); const p = s.players[s.turn]!; ck(s).tracks[p.id]!.trade = 4;
    s.bank.cloth! -= 5 - (p.hand.cloth ?? 0); p.hand.cloth = 5;
    expect(() => applyAction(s, p.id, ext('improve', { track: 'trade' }))).toThrow();
    const done = applyAction(s, p.id, ext('improve', { track: 'trade', city: p.cities[0] }));
    expect(ck(done).metro.trade).toEqual({ owner: p.id, city: p.cities[0], permanent: true }); expectCardsConserved(done);
    // Level 4 can still be taken over; the owner's level 5 makes it safe, and the track ends there.
    ck(s).metro.trade = { owner: p.id, city: p.cities[0]!, permanent: false };
    const safe = applyAction(s, p.id, ext('improve', { track: 'trade' })); expect(ck(safe).metro.trade!.permanent).toBe(true);
    safe.bank.cloth! -= 5; safe.players[safe.turn]!.hand.cloth = 5; expect(legalActions(safe, p.id).some(a => a.type === 'extension' && a.command === 'improve' && (a.payload as { track: string }).track === 'trade')).toBe(false);
  });
  it('lets Crane take one commodity off the next improvement, so level 1 is free', () => {
    const s = toAction(ready()); const p = s.players[s.turn]!; ck(s).progress[p.id] = ['crane'];
    for (const id of ['cloth', 'coin', 'paper']) { s.bank[id]! += p.hand[id] ?? 0; p.hand[id] = 0; }
    expect(() => applyAction(s, p.id, ext('improve', { track: 'trade' }))).toThrow();
    const lifted = applyAction(s, p.id, ext('playProgress', { card: 'crane' })); const free = applyAction(lifted, p.id, ext('improve', { track: 'trade' }));
    expect(ck(free).tracks[p.id]!.trade).toBe(1); expect(free.players[s.turn]!.hand).toEqual(p.hand); expectCardsConserved(free);
    expect(() => applyAction(free, p.id, ext('improve', { track: 'science' }))).toThrow(); // only once
  });
  it('starts with a settlement and a city, and keeps the robber out until the first attack', () => {
    const s = ready(); for (const p of s.players) { expect(p.settlements).toHaveLength(1); expect(p.cities).toHaveLength(1); }
    const seven = rollWith(s, [3, 4, 4]); expect(seven.phase).toBe('action'); expect(seven.board.robber).toBe('');
  });
});

it('a turn timer discards progress cards over the limit, which the turn cannot end without', () => {
  const s = toAction(ready()); s.turn = 0; ck(s).progress.p0 = ['merchant', 'crane', 'mining', 'irrigation', 'warlord', 'merchant'];
  expect(() => applyAction(s, 'p0', { type: 'endTurn' })).toThrow('Cannot end turn');
  const next = resolveExpiry(stampDeadlines({ ...s, timers: { turnMs: 1000, decisionMs: 500 } }, undefined, 0), 1000, seededRandom(1));
  expect(next.turn).toBe(1); expect(ck(next).progress.p0).toHaveLength(4);
});
