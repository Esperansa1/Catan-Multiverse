import {
  Action, Development, GAME_RULES, GameState, Player, Random, amount, applyAction, createGame, legalActions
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
  for (const card of Object.keys(state.bank)) {
    const missing = Math.min(Math.max(0, target - amount(player.hand, card)), amount(state.bank, card));
    player.hand[card] = amount(player.hand, card) + missing;
    state.bank[card] = amount(state.bank, card) - missing;
  }
}

export function createSandboxGame(owner: Identity, mapId: string, seed: number): GameState {
  const identities = [owner, ...SANDBOX.demoNames.map((name, index) => ({
    id: `${owner.id}:demo:${index}`, name, color: COLORS[index + 1]!
  }))];
  let state = createGame(identities, mapId, seed);
  while (state.phase === 'setupSettlement' || state.phase === 'setupRoad') {
    const actor = state.players[state.turn]!;
    const placing = state.phase === 'setupSettlement' ? 'placeSettlement' : 'placeRoad';
    state = applyAction(state, actor.id, legalActions(state, actor.id).find(action => action.type === placing)!);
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
  next.pending = [];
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

/** The first demo player who can afford the owner's offer accepts it. An "any card" offer is answered with a card they hold. */
export function demoAcceptsTrade(state: GameState, ownerId: string): { state: GameState; partnerId?: string } {
  const offer = state.offers.at(-1);
  if (offer) for (const demo of state.players.filter(player => player.id !== ownerId)) {
    try {
      const resource = offer.receiveAny ? Object.keys(demo.hand).find(card => amount(demo.hand, card) > 0 && !amount(offer.give, card)) : undefined;
      state = applyAction(state, demo.id, { type: 'respondTrade', offerId: offer.id, accept: true, resource });
      return { state: applyAction(state, ownerId, { type: 'acceptTrade', offerId: offer.id, partnerId: demo.id }), partnerId: demo.id };
    } catch { /* Try another demo player when this one cannot afford the offer. */ }
  }
  return { state };
}

/** Sandbox rolls never land on the robber number, so the table stays easy to explore. */
export function rerollWithoutRobber(state: GameState, actorId: string, action: Action, random: Random): GameState {
  for (;;) {
    const next = applyAction(state, actorId, action, random);
    if (next.dice?.slice(0, GAME_RULES.baseDiceCount).reduce((a, b) => a + b, 0) !== GAME_RULES.robberRoll) return next;
  }
}
