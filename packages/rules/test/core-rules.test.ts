import { describe, expect, it } from 'vitest';
import {
  GAME_RULES, applyAction, createGame, legalActions, legalRoadEdges, legalSettlementVertices, nextDeadline, pick, playerView, resolveExpiry, roadLength, seededRandom, stampDeadlines,
  type Action, type Hand, type GameState, type Resource
} from '../src/index.js';
import { expectCardsConserved, people } from './helpers.js';

/** A base game after setup in the action phase of p0, with empty hands. */
function ready(timers?: GameState['timers']): GameState {
  const random = seededRandom(5); let s = createGame(people(3), 'classic', 5, [], undefined, 5, timers);
  while (s.phase.startsWith('setup')) { const id = s.players[s.turn]!.id; s = applyAction(s, id, pick(legalActions(s, id), random), random); }
  s = { ...structuredClone(s), phase: 'action', turn: 0 };
  for (const p of s.players) for (const id of Object.keys(p.hand)) { s.bank[id]! += p.hand[id]!; p.hand[id] = 0; }
  return s;
}
const give = (s: GameState, player: number, cards: Partial<Record<Resource, number>>) => { for (const [id, n] of Object.entries(cards)) { s.players[player]!.hand[id]! += n; s.bank[id]! -= n; } return s; };
const play = (s: GameState, id: string, action: Action) => applyAction(s, id, action, seededRandom(1));
const otherEnd = (s: GameState, edge: string, v: string) => { const { a, b } = s.board.edges[edge]!; return a === v ? b : a; };

describe('longest road and largest army', () => {
  /** An empty board, and roads that never share a corner. */
  const bare = () => { const s = ready(); for (const p of s.players) { p.settlements = []; p.roads = []; p.cities = []; } return s; };
  function layRoad(s: GameState, player: number, length: number): string[] {
    const used = new Set(s.players.flatMap(p => p.roads).flatMap(e => [s.board.edges[e]!.a, s.board.edges[e]!.b]));
    const walk = (v: string, path: string[], corners: string[]): string[] | undefined => {
      if (path.length === length) return path;
      for (const edge of s.board.vertices[v]!.edges) { const to = otherEnd(s, edge, v); if (used.has(to) || corners.includes(to)) continue; const found = walk(to, [...path, edge], [...corners, to]); if (found) return found; }
      return undefined;
    };
    for (const v of Object.keys(s.board.vertices)) { const path = used.has(v) ? undefined : walk(v, [], [v]); if (path) { s.players[player]!.roads.push(...path); return path; } }
    throw new Error('No room for that road');
  }
  /** Any move brings the awards up to date. */
  const settle = (s: GameState) => play({ ...s, phase: 'action' }, s.players[s.turn]!.id, { type: 'endTurn' });
  const withRoads = (...lengths: number[]) => { const s = bare(); lengths.forEach((n, i) => n && layRoad(s, i, n)); return s; };

  it('gives the longest road from 5 segments on, for 2 points', () => {
    expect(settle(withRoads(4)).longestRoad).toBeUndefined();
    const s = settle(withRoads(5)); expect(s.longestRoad).toBe('p0'); expect(s.players[0]!.victoryPoints).toBe(GAME_RULES.awardPoints);
  });
  it('keeps the longest road on a tie and passes it to a longer one', () => {
    for (const [mine, theirs, before, after] of [[5, 5, 'p0', 'p0'], [5, 5, 'p1', 'p1'], [5, 6, 'p0', 'p1']] as const) { const s = withRoads(mine, theirs); s.longestRoad = before; expect(settle(s).longestRoad).toBe(after); }
  });
  it('gives the longest road to nobody when several players share a new longest one', () => {
    expect(settle(withRoads(5, 5)).longestRoad).toBeUndefined();
    const broken = withRoads(3, 6, 6); broken.longestRoad = 'p0'; expect(settle(broken).longestRoad).toBeUndefined();
    const short = withRoads(4); short.longestRoad = 'p0'; expect(settle(short).longestRoad).toBeUndefined();
  });
  it('cuts a road at a rival building, but not at its owner’s', () => {
    const s = bare(); const road = layRoad(s, 0, 6); s.longestRoad = 'p0';
    const [a, b] = [s.board.edges[road[2]!]!, s.board.edges[road[3]!]!]; const middle = [a.a, a.b].find(v => v === b.a || v === b.b)!;
    s.players[0]!.settlements = [middle]; expect(roadLength(s, s.players[0]!)).toBe(6);
    s.players[0]!.settlements = []; s.players[1]!.settlements = [middle]; expect(roadLength(s, s.players[0]!)).toBe(3); expect(settle(s).longestRoad).toBeUndefined();
  });
  it('gives the largest army from 3 knights on, keeps it on a tie and passes it to a larger one', () => {
    const army = (holder: string | undefined, ...knights: number[]) => { const s = bare(); s.largestArmy = holder; knights.forEach((n, i) => { s.players[i]!.playedKnights = n; }); return settle(s).largestArmy; };
    expect([army(undefined, 2), army(undefined, 3), army('p1', 3, 3), army('p0', 3, 3), army('p0', 3, 4)]).toEqual([undefined, 'p0', 'p1', 'p0', 'p1']);
  });
});

describe('turn order', () => {
  it('refuses everything another player tries on p0’s turn', () => {
    const rich = () => give(ready(), 1, { brick: 4, lumber: 4, wool: 4, grain: 4, ore: 4 });
    const s = rich(); s.players[1]!.development = ['knight', 'monopoly'];
    const roll = { ...rich(), phase: 'roll' as const }, robber = { ...rich(), phase: 'robber' as const };
    const land = Object.values(s.board.hexes).find(h => h.id !== s.board.robber && !h.vertices.some(v => s.players.some(p => p.settlements.includes(v))))!.id;
    const bank = legalActions({ ...s, turn: 1 }, 'p1').find(a => a.type === 'bankTrade')!; // at the rate p1 has
    const tries: [GameState, Action][] = [
      [roll, { type: 'roll' }], [s, bank], [s, { type: 'buyDevelopment' }], [s, { type: 'playDevelopment', card: 'knight' }],
      [s, { type: 'playDevelopment', card: 'monopoly', resource: 'ore' }], [s, { type: 'offerTrade', give: { brick: 1 }, receive: { ore: 1 } }], [robber, { type: 'moveRobber', hex: land }],
      [s, { type: 'upgradeCity', vertex: s.players[1]!.settlements[0]! }], [s, { type: 'placeRoad', edge: legalRoadEdges({ ...s, turn: 1 }, 'p1')[0]! }], [s, { type: 'endTurn' }]
    ];
    for (const [state, action] of tries) {
      expect(() => play(state, 'p1', action), JSON.stringify(action)).toThrow();
      expect(() => play({ ...state, turn: 1 }, 'p1', action), `${action.type} on their own turn`).not.toThrow();
    }
  });
});

describe('development cards', () => {
  it('plays one a turn, and none bought this turn', () => {
    const s = ready(); const p = s.players[0]!; p.development = ['monopoly', 'yearPlenty', 'monopoly'];
    const first = play(s, 'p0', { type: 'playDevelopment', card: 'monopoly', resource: 'ore' });
    expect(() => play(first, 'p0', { type: 'playDevelopment', card: 'yearPlenty', resources: ['ore', 'ore'] })).toThrow('Cannot play development card');
    expect(() => play(first, 'p0', { type: 'playDevelopment', card: 'monopoly', resource: 'ore' })).toThrow();
    p.development = ['monopoly']; p.newDevelopment = ['monopoly'];
    expect(() => play(s, 'p0', { type: 'playDevelopment', card: 'monopoly', resource: 'ore' })).toThrow();
  });
  it('Monopoly takes every card of one resource from every player and nothing else', () => {
    const s = give(give(give(ready(), 0, { ore: 1 }), 1, { ore: 3, wool: 2 }), 2, { ore: 2 }); s.players[0]!.development = ['monopoly'];
    const next = play(s, 'p0', { type: 'playDevelopment', card: 'monopoly', resource: 'ore' });
    expect(next.players.map(p => p.hand.ore)).toEqual([6, 0, 0]); expect(next.players[1]!.hand.wool).toBe(2); expectCardsConserved(next);
  });
});

describe('the robber', () => {
  const robber = (timers?: GameState['timers']) => { const s = ready(timers); s.phase = 'robber'; s.afterRobberPhase = 'action'; return s; };
  it('must move to another hex', () => {
    const s = robber(); expect(() => play(s, 'p0', { type: 'moveRobber', hex: s.board.robber })).toThrow('Illegal robber move');
    expect(legalActions(s, 'p0').some(a => a.type === 'moveRobber' && a.hex === s.board.robber)).toBe(false);
  });
  it('names a stolen card only to the thief and the victim', () => {
    const s = give(robber(), 1, { ore: 1 }); const hex = Object.values(s.board.hexes).find(h => h.id !== s.board.robber && h.terrain !== 'sea' && h.vertices.some(v => s.players[1]!.settlements.includes(v)))!.id;
    const next = play(s, 'p0', { type: 'moveRobber', hex, victim: 'p1' }); expect(next.players[0]!.hand.ore).toBe(1);
    const named = (viewer: string) => (playerView(next, viewer).log as { id: number; text: string }[]).slice(s.log.length - next.log.length).some(entry => /\bore\b/.test(entry.text));
    expect(['p0', 'p1', 'p2', 'spectator:test'].map(named)).toEqual([true, true, false, false]);
  });
});

describe('trade', () => {
  it('trades with the bank at 4:1, 3:1 at a general port and 2:1 at the port of that resource', () => {
    const s = give(ready(), 0, { ore: 4, wool: 4 }); const [corner] = s.players[0]!.settlements;
    const rates = (port: string | undefined) => {
      const at = structuredClone(s); for (const v of Object.values(at.board.vertices)) v.port = undefined; at.board.vertices[corner!]!.port = port as never;
      for (const card of ['ore', 'wool']) for (const rate of [1, 2, 3, 4]) {
        const trade = () => play(at, 'p0', { type: 'bankTrade', give: card, receive: 'brick', rate });
        if (rate === (port === card ? 2 : port === 'any' ? 3 : 4)) { const next = trade(); expect(next.players[0]!.hand).toMatchObject({ [card]: 4 - rate, brick: 1 }); expectCardsConserved(next); }
        else expect(trade, `${port} ${card} ${rate}`).toThrow('Bank trade unavailable');
      }
    };
    [undefined, 'any', 'ore'].forEach(rates);
  });
  it('refuses the same card on both sides, also when it answers an open offer', () => {
    const s = give(give(ready(), 0, { wool: 2, ore: 1 }), 1, { wool: 1, brick: 1 });
    for (const receive of [{ wool: 1 }, { wool: 1, brick: 1 }] as Hand[]) expect(() => play(s, 'p0', { type: 'offerTrade', give: { wool: 2 }, receive })).toThrow('same card');
    const open = play(s, 'p0', { type: 'offerTrade', give: { wool: 2 }, receive: {}, receiveAny: true }); const offerId = open.offers[0]!.id;
    expect(legalActions(open, 'p1').flatMap(a => a.type === 'respondTrade' && a.accept ? [a.resource] : [])).toEqual(['brick']);
    expect(() => play(open, 'p1', { type: 'respondTrade', offerId, accept: true, resource: 'wool' })).toThrow('same card');
    expect(play(open, 'p1', { type: 'respondTrade', offerId, accept: true, resource: 'brick' }).offers[0]!.responses.p1!.status).toBe('accepted');
  });
  describe('with several offers open', () => {
    const offer = (give: Hand, receive: Hand) => ({ type: 'offerTrade', give, receive }) as const;
    const yes = (offerId: number) => ({ type: 'respondTrade', offerId, accept: true }) as const;
    /** Offers 1 and 2 count on the same wool, offer 3 on the brick. p1 can pay for any one of them with a single ore. */
    const three = () => [offer({ wool: 1 }, { ore: 1 }), offer({ wool: 1 }, { grain: 1 }), offer({ brick: 1 }, { ore: 1 })]
      .reduce((s, action) => play(s, 'p0', action), give(give(give(ready(), 0, { wool: 1, brick: 1 }), 1, { ore: 1 }), 2, { grain: 1, ore: 1 }));
    it('keeps them side by side up to the limit, for every player to see', () => {
      const s = three();
      for (const id of ['p0', 'p1', 'p2']) expect(playerView(s, id).offers.map(o => o.id)).toEqual([1, 2, 3]);
      expect(() => play(s, 'p0', offer({ brick: 1 }, { wool: 1 }))).toThrow('already have 3 open offers');
      expect(legalActions(s, 'p0').some(a => a.type === 'offerTrade')).toBe(false);
      const fewer = play(s, 'p0', { type: 'cancelTrade', offerId: 2 });
      expect(fewer.offers.map(o => o.id)).toEqual([1, 3]);
      expect(legalActions(fewer, 'p0').some(a => a.type === 'offerTrade')).toBe(true);
      expect(play(fewer, 'p0', offer({ brick: 1 }, { grain: 1 })).offers.map(o => o.id)).toEqual([1, 3, 4]);
    });
    it('a trade withdraws the offers and the answers that can no longer be paid, and leaves the rest open', () => {
      let s = three();
      for (const [id, offerId] of [['p1', 1], ['p1', 3], ['p2', 2], ['p2', 3]] as const) s = play(s, id, yes(offerId));
      const next = play(s, 'p0', { type: 'acceptTrade', offerId: 1, partnerId: 'p1' });
      expect(next.offers.map(o => o.id)).toEqual([3]);
      expect(next.offers[0]!.responses).toEqual({ p2: { status: 'accepted', resource: undefined } });
      expect(() => play(next, 'p0', { type: 'acceptTrade', offerId: 2, partnerId: 'p2' })).toThrow('Offer unavailable');
      expect(() => play(next, 'p0', { type: 'acceptTrade', offerId: 3, partnerId: 'p1' })).toThrow('Offer unavailable');
      const last = play(next, 'p0', { type: 'acceptTrade', offerId: 3, partnerId: 'p2' });
      expect(last.players[0]!.hand).toMatchObject({ wool: 0, brick: 0, ore: 2 }); expect(last.offers).toEqual([]); expectCardsConserved(last);
    });
    it('the end of the turn, also a timed-out one, closes them all', () => {
      const s = three();
      expect(play(s, 'p0', { type: 'endTurn' }).offers).toEqual([]);
      const late = resolveExpiry({ ...s, deadline: 1 }, 2, seededRandom(1));
      expect(late.offers).toEqual([]); expect(late.turn).not.toBe(s.turn);
    });
  });
});

describe('building', () => {
  it('keeps settlements two roads apart', () => {
    const s = createGame(people(3), 'classic', 1); const vertex = legalSettlementVertices(s, 'p0')[0]!;
    const next = { ...play(s, 'p0', { type: 'placeSettlement', vertex }), phase: 'setupSettlement' as const, turn: 1 };
    for (const near of [vertex, ...s.board.vertices[vertex]!.edges.map(e => otherEnd(s, e, vertex))]) expect(() => play(next, 'p1', { type: 'placeSettlement', vertex: near })).toThrow('Illegal settlement location');
  });
  it('does not build a road past a rival building', () => {
    const s = give(ready(), 0, { brick: 1, lumber: 1 }); const [me, rival] = s.players;
    for (const p of s.players) { p.settlements = []; p.roads = []; }
    const corner = Object.values(s.board.vertices).find(v => v.edges.length === 3)!; const [road, onward] = corner.edges; me!.roads = [road!];
    expect(legalRoadEdges(s, 'p0')).toContain(onward);
    rival!.settlements = [corner.id];
    expect(legalRoadEdges(s, 'p0')).not.toContain(onward); expect(() => play(s, 'p0', { type: 'placeRoad', edge: onward! })).toThrow('Illegal road location');
  });
});

it('gives each owed decision its own deadline', () => {
  const s = give({ ...ready({ turnMs: 60_000, decisionMs: 20_000 }), phase: 'roll' }, 1, { ore: 8 });
  const rolled = stampDeadlines(applyAction(s, 'p0', { type: 'roll', dice: [3, 4] }), s, 1000);
  expect(rolled.pending).toMatchObject([{ kind: 'discard', player: 'p1', deadline: 21_000 }]); expect(nextDeadline(rolled)).toBe(21_000);
});
