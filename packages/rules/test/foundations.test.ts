import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  BaseRuleModule, GameState, applyAction, configuredModules, createGame, legalActions, legalRoadEdges, legalSettlementVertices,
  nextDeadline, parseAction, parseTimers, playerView, registerCardType, registerRuleModule, resolveExpiry,
  seededRandom, stampDeadlines, sumHand, cardIdsFor, startingBank, emptyHand
} from '../src/index.js';
import { expectCardsConserved, expectViewsHideSecrets, people } from './helpers.js';

// The next test file in this worker loads the rules anew, without the module and card registered here.
afterAll(() => { vi.resetModules(); });

function finishSetup(state: GameState) {
  while (state.phase.startsWith('setup')) {
    const id = state.players[state.turn]!.id;
    state = applyAction(state, id, state.phase === 'setupSettlement'
      ? { type: 'placeSettlement', vertex: legalSettlementVertices(state, id)[0]! }
      : { type: 'placeRoad', edge: legalRoadEdges(state, id)[0]! });
  }
  return state;
}

describe('server-owned randomness', () => {
  it('ignores client dice when the server supplies a random source, and needs dice without one', () => {
    const state = finishSetup(createGame(people(3), 'classic', 1));
    const rolled = applyAction(state, 'p0', { type: 'roll', dice: [1, 1] }, seededRandom(5));
    const again = applyAction(state, 'p0', { type: 'roll' }, seededRandom(5));
    expect(rolled.dice).toEqual(again.dice);
    expect(() => applyAction(state, 'p0', { type: 'roll' })).toThrow('Invalid dice');
    expect(() => applyAction(state, 'p0', { type: 'roll', dice: [0, 9] })).toThrow('Invalid dice');
  });
  it('replays the same game from the same seed', () => {
    const play = () => {
      const random = seededRandom(11);
      let s = finishSetup(createGame(people(3), 'classic', 1));
      s = applyAction(s, 'p0', { type: 'roll' }, random);
      return s;
    };
    expect(play()).toEqual(play());
  });
  it('queues a pending discard for every player over the limit when a seven is rolled', () => {
    let s = finishSetup(createGame(people(3), 'classic', 1));
    s.players[1]!.hand.brick! += 8; s.bank.brick! -= 8;
    const owed = Math.floor(sumHand(s.players[1]!.hand) / 2);
    s = applyAction(s, 'p0', { type: 'roll', dice: [3, 4] });
    expect(s.phase).toBe('discard');
    expect(s.pending).toMatchObject([{ kind: 'discard', player: 'p1', count: owed }]);
  });
});

describe('input validators', () => {
  const ctx = { expansions: [], scenarioId: 'base' } as const;
  it('drops fields only the server may set', () => {
    expect(parseAction({ type: 'roll', dice: [6, 6] }, ctx)).toEqual({ type: 'roll' });
    expect(parseAction({ type: 'buyDevelopment', card: 'victoryPoint' }, ctx)).toEqual({ type: 'buyDevelopment' });
    expect(parseAction({ type: 'moveRobber', hex: 'h:0,0', victim: 'p1', stolen: 'ore' }, ctx)).toEqual({ type: 'moveRobber', hex: 'h:0,0', victim: 'p1' });
  });
  it('rejects malformed actions and unknown cards', () => {
    for (const bad of [null, 'roll', { type: 'nope' }, { type: 'placeRoad' }, { type: 'discard', cards: { gold: 1 } },
      { type: 'discard', cards: { brick: -1 } }, { type: 'offerTrade', give: [], receive: {} }, { type: 'bankTrade', give: 'ore', receive: 'brick', rate: 1.5 },
      { type: 'extension', module: 'seafarers', command: 'x' }]) {
      expect(() => parseAction(bad, ctx), JSON.stringify(bad)).toThrow();
    }
  });
  it('validates timer settings', () => {
    expect(parseTimers(undefined)).toEqual({ turnMs: 0, decisionMs: 0 });
    expect(() => parseTimers({ turnMs: -1 })).toThrow();
    expect(() => parseTimers({ turnMs: 1e12 })).toThrow();
  });
});

describe('rule module hooks and one expansion per game', () => {
  class Hooked extends BaseRuleModule {
    readonly id = 'explorersPirates' as const;
    readonly scenarios = ['hooked'];
    rollDice() { return [2, 2, 3]; }
    rollTotal(_s: GameState, dice: number[]) { return dice[0]! + dice[1]!; }
    targetScore() { return 4; }
    points() { return 1; }
    nextTurn(s: GameState) { return { turn: (s.turn + 1) % s.players.length, phase: 'roll' }; }
    validateCommand(command: string, payload: unknown) { if (command !== 'ping') throw new Error('Unknown command'); return payload; }
  }
  registerRuleModule(new Hooked());
  registerCardType({ id: 'fish', kind: 'token', bank: 3, module: 'explorersPirates' });

  it('rejects more than one expansion', () => {
    expect(() => configuredModules(['explorersPirates', 'seafarers'], 'hooked')).toThrow('at most one expansion');
    expect(() => createGame(people(3), 'classic', 1, ['explorersPirates', 'seafarers'], 'hooked')).toThrow();
  });
  it('lets a module define dice, scoring and target score', () => {
    let s = finishSetup(createGame(people(3), 'classic', 1, ['explorersPirates'], 'hooked'));
    expect(s.targetScore).toBe(4);
    s = { ...s, phase: 'roll', turn: 0 };
    expect(applyAction(s, 'p0', { type: 'roll' }, seededRandom(1)).dice).toEqual([2, 2, 3]);
    expect(applyAction(s, 'p0', { type: 'roll' }, seededRandom(1)).phase).toBe('action');
  });
  it('adds module card types to hands and the bank only for that expansion', () => {
    expect(cardIdsFor([])).not.toContain('fish');
    expect(startingBank(['explorersPirates']).fish).toBe(3);
    const s = createGame(people(3), 'classic', 1, ['explorersPirates'], 'hooked');
    expect(s.players[0]!.hand.fish).toBe(0);
    expect(emptyHand().fish).toBeUndefined();
    expectCardsConserved(s);
    expect(playerView(s, 'p0').cardTypes.some(c => c.id === 'fish')).toBe(true);
  });
  it('checks module commands in the validator', () => {
    const ctx = { expansions: ['explorersPirates' as const], scenarioId: 'hooked' };
    expect(parseAction({ type: 'extension', module: 'explorersPirates', command: 'ping', payload: 1 }, ctx).type).toBe('extension');
    expect(() => parseAction({ type: 'extension', module: 'explorersPirates', command: 'bad' }, ctx)).toThrow('Unknown command');
    expect(() => parseAction({ type: 'extension', module: 'seafarers', command: 'ping' }, ctx)).toThrow();
  });
});

describe('views and the action log', () => {
  it('hides hands, the deck and private log lines from the other players', () => {
    let s = finishSetup(createGame(people(3), 'classic', 1));
    s = applyAction(s, 'p0', { type: 'roll', dice: [1, 1] });
    s.players[0]!.hand.wool = 1; s.players[0]!.hand.grain = 1; s.players[0]!.hand.ore = 1;
    s.bank.wool--; s.bank.grain--; s.bank.ore--;
    s = applyAction(s, 'p0', { type: 'buyDevelopment' }, seededRandom(2));
    expect(s.log.some(e => e.to)).toBe(true);
    expectViewsHideSecrets(s);
    expect(playerView(s, 'p0').log.some(e => e.text.startsWith('You drew'))).toBe(true);
    expect(playerView(s, 'p1').log.some(e => e.text.startsWith('You drew'))).toBe(false);
  });
  it('logs starting resources and every player\'s production gains publicly, after the roll line', () => {
    let s = finishSetup(createGame(people(3), 'classic', 28601, [], 'base', 1));
    const starting = s.log.filter(e => e.text.includes('received starting resources'));
    expect(starting).toHaveLength(3);
    expect(starting.every(e => !e.to && /: \d+ \w+(, \d+ \w+)*\.$/.test(e.text))).toBe(true);
    const total = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].find(n => Object.values(s.board.hexes).some(h => h.number === n && h.id !== s.board.robber
      && h.vertices.some(v => s.players.some(p => p.settlements.includes(v)))))!;
    const before = s.players.map(p => sumHand(p.hand));
    const from = s.log.length;
    s = applyAction(s, 'p0', { type: 'roll', dice: [Math.ceil(total / 2), Math.floor(total / 2)] });
    const lines = s.log.slice(from).map(e => e.text);
    expect(lines[0]).toBe(`${s.players[0]!.name} rolled ${total}.`);
    const gainers = s.players.filter((p, i) => sumHand(p.hand) > before[i]!);
    expect(gainers.length).toBeGreaterThan(0);
    expect(lines.slice(1)).toEqual(gainers.map(p => expect.stringMatching(new RegExp(`^${p.name} got \\d+ \\w+`))));
    expect(s.log.slice(from).every(e => !e.to)).toBe(true);
  });
  it('derives the legal placement lists from legalActions', () => {
    const s = createGame(people(3), 'classic', 1);
    const view = playerView(s, 'p0');
    expect(view.legal.settlements).toEqual(legalActions(s, 'p0').flatMap(a => a.type === 'placeSettlement' ? [a.vertex] : []));
    expect(playerView(s, 'p1').legal.settlements).toEqual([]);
  });
  it('keeps the sea frame in the state', () => {
    const s = createGame(people(3), 'classic', 1);
    expect(s.board.frame).toHaveLength(18);
    expect(s.board.frame.every(c => !s.board.hexes[`h:${c.q},${c.r}`])).toBe(true);
  });
});

describe('turn timers', () => {
  const timed = () => finishSetup(createGame(people(3), 'classic', 1, [], 'base', 1, { turnMs: 1000, decisionMs: 500 }));
  it('stamps deadlines only when timers are on and keeps one for an unchanged step', () => {
    const off = stampDeadlines(createGame(people(3), 'classic', 1), undefined, 100);
    expect(off.deadline).toBeUndefined();
    const s = stampDeadlines(timed(), undefined, 100);
    expect(s.deadline).toBe(1100);
    expect(stampDeadlines(s, s, 900).deadline).toBe(1100);
    const rolled = stampDeadlines(applyAction(s, 'p0', { type: 'roll', dice: [1, 1] }), s, 900);
    expect(rolled.deadline).toBe(1900);
    expect(nextDeadline(rolled)).toBe(1900);
  });
  it('forces a roll, any discards, a robber move and the end of turn when the step expires', () => {
    let s = timed();
    s = stampDeadlines(s, undefined, 0);
    for (const p of s.players) { p.hand.brick! += 4; p.hand.lumber! += 4; s.bank.brick -= 4; s.bank.lumber -= 4; }
    const random = seededRandom(3);
    const next = resolveExpiry(s, 5000, random);
    expect(next.turn).toBe(1);
    expect(next.phase).toBe('roll');
    expect(next.offers).toEqual([]);
    expectCardsConserved(next);
  });
  it('settles a lapsed discard alone, at random', () => {
    let s = timed();
    for (const p of s.players) { p.hand.brick! += 5; p.hand.lumber! += 5; s.bank.brick -= 5; s.bank.lumber -= 5; }
    s = applyAction(s, 'p0', { type: 'roll', dice: [3, 4] });
    s = stampDeadlines(s, undefined, 0);
    expect(s.pending).toHaveLength(3);
    s.pending[1]!.deadline = 10; s.deadline = 99999;
    const next = resolveExpiry(s, 20, seededRandom(4));
    expect(next.pending.map(d => d.player)).toEqual(['p0', 'p2']);
    expectCardsConserved(next);
  });
  it('places a random legal piece when a setup step expires', () => {
    let s = stampDeadlines(createGame(people(3), 'classic', 1, [], 'base', 1, { turnMs: 1000, decisionMs: 500 }), undefined, 0);
    s = resolveExpiry(s, 2000, seededRandom(1));
    expect(s.players[0]!.settlements).toHaveLength(1);
    expect(s.players[0]!.roads).toHaveLength(1);
    expect(s.turn).toBe(1);
  });
});
