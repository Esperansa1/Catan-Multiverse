import { legalActions, pick, type Action, type GameState, type Random } from '@hex/rules';

/**
 * Browser-test support only. Set by the Playwright web server, never by Docker or a normal start, so live rooms
 * never accept the command that uses it.
 */
export const E2E_HOOKS = process.env.HEX_E2E_HOOKS === '1';
/** Most moves one fast-forward command may play, so a single message cannot keep the room busy. */
export const E2E_MAX_STEPS = 2000;
/** Largest message in bytes, so a test can load a whole game state. The normal limit stays at the transport's default. */
export const E2E_MAX_PAYLOAD = 1024 * 1024;
/** Moves that rarely help a game end; random play skips them most of the time. */
const IDLE = new Set(['endTurn', 'respondTrade', 'offerTrade', 'cancelTrade', 'bankTrade']);

/**
 * Play up to `steps` random legal moves for whoever may act, as the random-play rules tests do. `random` picks the
 * moves; `play` applies each one the way the room applies a player's action (so it is recorded for the replay).
 * Stops when the game ends, or when `untilTurnOf`'s next turn begins and nobody else still owes a decision.
 */
export function advanceRandomly(game: GameState, steps: number, random: Random,
  play: (game: GameState, actor: string, action: Action) => GameState, untilTurnOf?: string): GameState {
  let away = false;
  for (let i = 0; i < Math.min(steps, E2E_MAX_STEPS) && game.phase !== 'finished'; i++) {
    const theirs = game.players[game.turn]!.id === untilTurnOf;
    if (away && theirs && !game.pending.some(decision => decision.player !== untilTurnOf)) break;
    away ||= !theirs;
    const options = game.players.flatMap(p => legalActions(game, p.id).map(action => ({ id: p.id, action })));
    if (!options.length) throw new Error(`No legal action in phase ${game.phase}`);
    const productive = options.filter(o => !IDLE.has(o.action.type));
    const choice = pick(productive.length && random.int(5) ? productive : options, random);
    game = play(game, choice.id, choice.action);
  }
  return game;
}
