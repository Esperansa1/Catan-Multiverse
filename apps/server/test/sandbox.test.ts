import { describe, expect, it } from 'vitest';
import { GAME_RULES, MAPS, RESOURCES, applyAction, playerView } from '@hex/rules';
import { SANDBOX, createSandboxGame, prepareSandboxRobber, prepareSandboxRoll, refillSandbox } from '../src/sandbox.js';

const owner = { id: 'owner', name: 'Explorer', color: '#d42' };
const makeGame = (mapId = MAPS[0]!.id) => createSandboxGame(owner, mapId, 123);

describe('sandbox table', () => {
  it.each(MAPS.filter(map => !map.expansions.length && map.supportedPlayers.includes(3)))('starts on $name without a lobby', map => {
    const state = makeGame(map.id);
    expect(state.phase).toBe('action');
    expect(state.players).toHaveLength(1 + SANDBOX.demoNames.length);
    expect(state.players[state.turn]?.id).toBe(owner.id);
    for (const player of state.players) {
      expect(player.settlements).toHaveLength(2);
      expect(player.roads).toHaveLength(2);
      expect(player.connected).toBe(true);
    }
    for (const resource of RESOURCES) {
      expect(state.players[0]!.hand[resource]).toBeGreaterThanOrEqual(SANDBOX.playerHandTarget);
      expect(state.bank[resource] + state.players.reduce((total, player) => total + player.hand[resource], 0))
        .toBe(GAME_RULES.startingBankPerResource);
    }
    expect(state.players[0]!.development).toEqual(expect.arrayContaining(SANDBOX.previewDevelopment));
    const demoView = playerView(state, state.players[1]!.id);
    expect(demoView.players[0]!.hand).toBeUndefined();
    expect(demoView.players[0]!.development).toBeUndefined();
  });

  it('refills resources and prepares another turn without altering other rooms', () => {
    const original = makeGame();
    const spent = applyAction(original, owner.id, { type: 'upgradeCity', vertex: original.players[0]!.settlements[0]! });
    const refilled = refillSandbox(spent, owner.id);
    for (const resource of RESOURCES) {
      expect(refilled.players[0]!.hand[resource]).toBeGreaterThanOrEqual(SANDBOX.playerHandTarget);
      expect(refilled.bank[resource] + refilled.players.reduce((total, player) => total + player.hand[resource], 0))
        .toBe(GAME_RULES.startingBankPerResource);
    }
    expect(original.players[0]!.cities).toHaveLength(0);
    const nextRoll = prepareSandboxRoll(refilled, owner.id);
    expect(nextRoll.phase).toBe('roll');
    expect(nextRoll.turn).toBe(0);
    expect(prepareSandboxRobber(refilled, owner.id).phase).toBe('robber');
  });
});
