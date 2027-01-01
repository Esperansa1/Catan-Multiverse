import { describe, expect, it, vi } from 'vitest';
import { CLASSIC_SKINS, applyAction, createGame, legalActions, pick, playerView, seededRandom, type GameState } from '@hex/rules';
import { casesFor } from '../../../packages/rules/test/helpers';
import type { Snapshot } from '../src/types';

// The expansions' files read the page's address.
vi.stubGlobal('location', new URL('http://localhost'));
const [{ cuesBetween }, { clientModulesFor }] = await Promise.all([import('../src/cues'), import('../src/modules')]);
await Promise.all([import('../src/seafarers'), import('../src/ck'), import('../src/tb'), import('../src/ep')]);

const seats = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase(), connected: true, ready: true, skins: CLASSIC_SKINS }));
/** What the browser holds: like the real one, it keeps the board parts that did not change. */
const see = (game: GameState | undefined, viewerId = 'a', before?: Snapshot, more: Partial<Snapshot> = {}): Snapshot => {
  const view = game && playerView(game, viewerId);
  if (view && before?.game) view.board = { ...view.board, edges: before.game.board.edges };
  return { viewerId, seats, chat: [], game: view, ...more } as Snapshot;
};
const base = () => createGame(seats, 'classic', 7, [], undefined, 9);
/** The cues for a viewer when `change` happens to a game. */
const heard = (change: (game: GameState) => void, viewer = 'a', start: (game: GameState) => void = () => {}) => {
  const game = base(); game.phase = 'action'; start(game);
  const next = structuredClone(game); change(next);
  const before = see(game, viewer);
  return cuesBetween(before, see(next, viewer, before));
};

/** Parts of an expansion's state that only a certain card or token brings into play; they have a test of their own. */
const RARE = ['merchant', 'boot'];

describe('what the table sounds like', () => {
  it('says nothing about a table that was already there, except whose turn it is', () => {
    expect(cuesBetween(undefined, see(base(), 'b'))).toEqual([]);
    expect(cuesBetween(undefined, see(base(), 'a'))).toEqual(['turn']);
  });
  it('starts a game, and a rematch', () => {
    expect(cuesBetween(see(undefined, 'b'), see(base(), 'b'))).toEqual(['start']);
    expect(cuesBetween(see(base(), 'b'), see(base(), 'b'))).toEqual(['start']);
  });
  it('hears a roll without a player behind it, and warns of a seven', () => {
    const roll = (dice: number[]) => (g: GameState) => { g.dice = dice; const total = dice[0]! + dice[1]!; g.diceCounts = { ...g.diceCounts, [total]: (g.diceCounts[total] ?? 0) + 1 }; };
    expect(heard(roll([2, 3]))).toEqual(['dice']);
    expect(heard(roll([3, 4]))).toEqual(['dice', 'seven']);
    // The event die of Cities & Knights does not count.
    expect(heard(roll([3, 4, 1]))).toEqual(['dice', 'seven']);
    expect(heard(roll([1, 2, 4]))).toEqual(['dice']);
  });
  it('tells the robbed player apart from the others', () => {
    const cards = (g: GameState) => { g.players[1]!.hand.ore = 1; };
    const rob = (g: GameState) => { g.board = { ...g.board, robber: Object.keys(g.board.hexes).find(id => id !== g.board.robber)! }; g.players[1]!.hand.ore = 0; };
    expect(heard(rob, 'b', cards)).toEqual(['robbed']);
    expect(heard(rob, 'c', cards)).toEqual(['robber']);
  });
  it('has a sound for a new offer, an award, a decision that is due and the end', () => {
    const offer = (g: GameState) => { g.offers = [{ id: 1, from: 'a', to: ['b', 'c'], give: {}, receive: {}, responses: {} } as unknown as GameState['offers'][number]]; };
    expect(heard(offer, 'b')).toEqual(['offer']);
    expect(heard(offer, 'a')).toEqual(['trade']);
    expect(heard(g => { g.longestRoad = 'b'; }, 'b')).toEqual(['award']);
    expect(heard(g => { g.pending = [{ id: 1, kind: 'discard', player: 'b', count: 4 } as GameState['pending'][number]]; }, 'b')).toEqual(['attention']);
    const win = (g: GameState) => { g.winner = 'a'; g.phase = 'finished'; };
    expect([heard(win, 'a'), heard(win, 'b')]).toEqual([['win'], ['gameOver']]);
  });
  it('tells the maker of an offer how it is answered, and nobody else', () => {
    const offer = (status?: string) => (g: GameState) => { g.offers = [{ id: 1, from: 'a', to: ['b', 'c'], give: {}, receive: {}, responses: status ? { b: { status } } : {} } as unknown as GameState['offers'][number]]; };
    expect(heard(offer('accepted'), 'a', offer())).toEqual(['accepted']);
    expect(heard(offer('rejected'), 'a', offer())).toEqual(['declined']);
    expect(heard(offer('accepted'), 'c', offer())).toEqual([]);
  });
  it('hears a knight, a city that falls, an award that is taken away, and a player close to winning', () => {
    expect(heard(g => { g.players[1]!.playedKnights++; })).toEqual(['knight']);
    const city = (g: GameState) => { g.players[1]!.cities = [Object.keys(g.board.vertices)[0]!]; };
    expect(heard(g => { g.players[1]!.settlements = g.players[1]!.cities; g.players[1]!.cities = []; }, 'a', city)).toEqual(['crumble']);
    const taken = (g: GameState) => { g.longestRoad = 'b'; }, held = (g: GameState) => { g.longestRoad = 'a'; };
    expect([heard(taken, 'a', held), heard(taken, 'b', held), heard(taken, 'c', held)]).toEqual([['lost'], ['award'], ['award']]);
    const points = (n: number) => (g: GameState) => { g.players[1]!.victoryPoints = g.targetScore - n; };
    expect([heard(points(1), 'a', points(2)), heard(points(1), 'a', points(1)), heard(points(2), 'a', points(3))]).toEqual([['nearWin'], [], []]);
  });
  it('hears players get ready in the lobby, and guests hear the host choose', () => {
    const lobby = (ready: string[], more: Partial<Snapshot> = {}) => see(undefined, 'a', undefined, { hostId: 'a', mapId: 'classic', seats: seats.map(s => ({ ...s, ready: ready.includes(s.id) })), ...more });
    expect(cuesBetween(lobby(['a']), lobby(['a', 'b']))).toEqual(['ready']);
    expect(cuesBetween(lobby([]), lobby(['a']))).toEqual([]); // the viewer's own click is heard already
    expect(cuesBetween(lobby(['a', 'b']), lobby(['a', 'b', 'c']))).toEqual(['allReady']);
    const other = { mapId: 'grandIsland' };
    expect(cuesBetween(lobby([]), lobby([], other))).toEqual([]);
    expect(cuesBetween(lobby([], { hostId: 'b' }), lobby([], { hostId: 'b', ...other }))).toEqual(['toggle']);
  });
  it('hears the merchant and the old boot', () => {
    for (const [mapId, id, scenario, change, cue] of [['classic', 'citiesKnights', 'citiesKnights', { merchant: { hex: 'h', owner: 'a' } }, 'coin'], ['tb-fishermen', 'tradersBarbarians', 'fishermen', { boot: 'a' }, 'boot']] as const) {
      const game = createGame(seats, mapId, 7, [id], scenario, 9), next = structuredClone(game), before = see(game);
      Object.assign(next.moduleState[id] as object, change);
      expect(cuesBetween(before, see(next, 'a', before))).toEqual([cue]);
    }
  });
  it('hears chat and players coming and going, but not the viewer', () => {
    const before = see(undefined), away = seats.map(s => s.id === 'b' ? { ...s, connected: false } : s);
    expect(cuesBetween(before, see(undefined, 'a', before, { chat: [{ id: 1, from: 'b', text: 'hi' }] }))).toEqual(['chat']);
    expect(cuesBetween(before, see(undefined, 'a', before, { chat: [{ id: 1, from: 'a', text: 'hi' }] }))).toEqual([]);
    expect(cuesBetween(before, see(undefined, 'a', before, { seats: away }))).toEqual(['leave']);
    expect(cuesBetween(see(undefined, 'a', undefined, { seats: away }), before)).toEqual(['join']);
  });
  it('every state an expansion wants heard exists, and is heard in play', () => {
    const missed: string[] = [];
    for (const id of ['seafarers', 'citiesKnights', 'tradersBarbarians', 'explorersPirates']) {
      const wanted = clientModulesFor([id])[0]!.cues!.map(c => c.field), fields = new Set<string>(), cues = new Set<string>();
      const own = { seafarers: 'sail', citiesKnights: 'drum', tradersBarbarians: 'coin', explorersPirates: 'sail' }[id]!;
      const done = () => cues.has(own) && wanted.every(field => fields.has(field)); // nothing left to listen for
      for (const { mapId, expansions, scenario } of casesFor(3).filter(c => c[3][0] === id).map(([, mapId, , expansions, scenario]) => ({ mapId, expansions, scenario }))) {
        const random = seededRandom(5); let game = createGame(seats, mapId, 5, expansions, scenario, 9); let seen = see(game);
        for (let step = 0; step < 250 && game.phase !== 'finished' && !done(); step++) {
          const moves = game.players.flatMap(p => legalActions(game, p.id).map(action => ({ id: p.id, action })));
          const useful = moves.filter(m => !['endTurn', 'offerTrade', 'cancelTrade', 'respondTrade', 'bankTrade'].includes(m.action.type));
          const move = pick(useful.length && random.int(5) ? useful : moves, random);
          game = applyAction(game, move.id, move.action, random);
          const next = see(game, 'a', seen); for (const cue of cuesBetween(seen, next)) cues.add(cue); seen = next;
          for (const field of Object.keys(seen.game!.moduleState[id] as object)) fields.add(field);
        }
      }
      for (const field of wanted) if (!fields.has(field) && !RARE.includes(field)) missed.push(`${id}.${field}`);
      if (!cues.has(own)) missed.push(`${id} never plays ${own}`);
    }
    expect(missed).toEqual([]);
  });
});
