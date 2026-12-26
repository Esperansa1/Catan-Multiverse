import { describe, expect, it } from 'vitest';
import { MAPS, RESOURCES, applyAction, seededRandom, sumHand, type GameState } from '@hex/rules';
import { resourceMotions } from '../src/motions.js';
import { createSandboxGame, demoAcceptsTrade, prepareSandboxRobber, prepareSandboxRoll } from '../src/sandbox.js';

const owner = { id: 'owner', name: 'Explorer', color: '#d42' };
const table = () => createSandboxGame(owner, MAPS[0]!.id, 123);
const cardsOf = (state: GameState, id: string) => sumHand(state.players.find(player => player.id === id)!.hand);

describe('resource motions', () => {
  it('shows every card a roll pays out, flying from a producing hex', () => {
    const before = prepareSandboxRoll(table(), owner.id);
    for (let seed = 1; seed <= 20; seed++) {
      const after = applyAction(before, owner.id, { type: 'roll' }, seededRandom(seed));
      const motions = resourceMotions(before, after, { type: 'roll' }, owner.id);
      for (const player of after.players) expect(motions.filter(m => m.toPlayer === player.id).reduce((sum, m) => sum + m.count, 0))
        .toBe(Math.max(0, cardsOf(after, player.id) - cardsOf(before, player.id)));
      for (const motion of motions) expect(after.board.hexes[motion.sourceHex!]!.terrain).toBe(motion.resource);
    }
  });

  it('keeps a stolen card face down', () => {
    const before = prepareSandboxRobber(table(), owner.id);
    const victim = before.players[1]!;
    const hex = Object.values(before.board.hexes).find(h => h.id !== before.board.robber && h.vertices.some(v => victim.settlements.includes(v)))!;
    const action = { type: 'moveRobber', hex: hex.id, victim: victim.id } as const;
    const after = applyAction(before, owner.id, action, seededRandom(1));
    expect(resourceMotions(before, after, action, owner.id)).toEqual([{ toPlayer: owner.id, sourcePlayer: victim.id, count: 1 }]);
  });

  it('swaps cards between the owner and the demo player who accepts', () => {
    const before = table();
    const [give, receive] = RESOURCES;
    const offer = { type: 'offerTrade', give: { [give]: 1 }, receive: { [receive]: 1 }, receiveAny: false } as const;
    const { state: after, partnerId } = demoAcceptsTrade(applyAction(before, owner.id, offer), owner.id);
    expect(partnerId).toBe(before.players[1]!.id);
    expect(resourceMotions(before, after, offer, owner.id, partnerId)).toEqual([
      { toPlayer: owner.id, resource: receive, count: 1, sourcePlayer: partnerId },
      { toPlayer: partnerId, resource: give, count: 1, sourcePlayer: owner.id }
    ]);
  });
});
