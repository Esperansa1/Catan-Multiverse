import {
  Development, GameState, Player, RESOURCES, applyAction, createGame,
  legalRoadEdges, legalSettlementVertices
} from '@hex/rules';
import { COLORS } from './config.js';

export const SANDBOX = {
  targetScore: 99,
  playerHandTarget: 4,
  demoHandTarget: 2,
  demoNames: ['Cedar', 'Stone'],
  previewDevelopment: ['knight', 'roadBuilding', 'yearPlenty', 'monopoly'] as Development[]
} as const;

type Identity = Pick<Player, 'id' | 'name' | 'color'>;

function topUp(state: GameState, player: Player, target: number): void {
  for (const resource of RESOURCES) {
    const amount = Math.min(Math.max(0, target - player.hand[resource]), state.bank[resource]);
    player.hand[resource] += amount;
    state.bank[resource] -= amount;
  }
}

export function createSandboxGame(owner: Identity, mapId: string, seed: number): GameState {
  const identities = [owner, ...SANDBOX.demoNames.map((name, index) => ({
    id: `${owner.id}:demo:${index}`, name, color: COLORS[index + 1]!
  }))];
  let state = createGame(identities, mapId, seed);
  while (state.phase === 'setupSettlement' || state.phase === 'setupRoad') {
    const actor = state.players[state.turn]!;
    const action = state.phase === 'setupSettlement'
      ? { type: 'placeSettlement' as const, vertex: legalSettlementVertices(state, actor.id)[0]! }
      : { type: 'placeRoad' as const, edge: legalRoadEdges(state, actor.id)[0]! };
    state = applyAction(state, actor.id, action);
  }
  topUp(state, state.players[0]!, SANDBOX.playerHandTarget);
  for (const demo of state.players.slice(1)) topUp(state, demo, SANDBOX.demoHandTarget);
  for (const card of SANDBOX.previewDevelopment) {
    const index = state.deck.indexOf(card);
    if (index >= 0) state.players[0]!.development.push(...state.deck.splice(index, 1));
  }
  state.phase = 'action';
  state.targetScore = SANDBOX.targetScore;
  state.lastEvent = 'Sandbox ready. Build, trade, or explore the board.';
  return state;
}

export function refillSandbox(state: GameState, ownerId: string): GameState {
  const next = structuredClone(state);
  const owner = next.players.find(player => player.id === ownerId);
  if (!owner) throw new Error('Sandbox owner missing');
  topUp(next, owner, SANDBOX.playerHandTarget);
  next.lastEvent = `${owner.name} refilled their resources.`;
  return next;
}

export function prepareSandboxRoll(state: GameState, ownerId: string): GameState {
  const next = structuredClone(state);
  const turn = next.players.findIndex(player => player.id === ownerId);
  if (turn < 0) throw new Error('Sandbox owner missing');
  next.turn = turn;
  next.phase = 'roll';
  next.dice = undefined;
  next.discards = {};
  next.offers = [];
  next.playedDevelopmentThisTurn = false;
  next.freeRoads = 0;
  next.players[turn]!.newDevelopment = [];
  next.winner = undefined;
  next.lastEvent = 'Roll the dice when you are ready.';
  return next;
}

export function prepareSandboxRobber(state: GameState, ownerId: string): GameState {
  const next = prepareSandboxRoll(state, ownerId);
  next.phase = 'robber';
  next.afterRobberPhase = 'action';
  next.lastEvent = 'Choose a hex for the robber.';
  return next;
}
