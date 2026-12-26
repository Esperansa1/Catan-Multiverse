import { amount, registerCardType, sumHand, type Hand } from '../cards.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, GameState, Player } from '../model.js';
import { str, type Payload } from '../payload.js';
import { addPending } from '../pending.js';
import type { Random } from '../random.js';
import { productionDice } from '../base.js';
import { GAME_RULES } from '../constants.js';
import { active, fail, fromActive, player, shuffled } from '../util.js';
import { applyCommand, settlesDecision } from './commands.js';
import { barbarianAttack, drawProgress, enforceHandLimit } from './events.js';
import { legalCommands } from './legal.js';
import {
  CK, CK_RULES, PROGRESS, TRACKS, ck, commodities, freshTurn, hand, isCkDecision, level, resources, syncKnights, totalVictoryPoints, wallsOf, type CkState, type Track
} from './state.js';

for (const id of ['paper', 'cloth', 'coin']) registerCardType({ id, kind: 'commodity', bank: CK_RULES.commodityBank, module: CK });

export class CitiesKnightsModule extends BaseRuleModule {
  readonly id = CK;
  readonly scenarios = ['citiesKnights'];

  initialize(s: GameState, random: Random): void {
    const decks = Object.fromEntries(TRACKS.map(t => [t, shuffled(PROGRESS[t].flatMap(c => Array<string>(c.copies).fill(c.id)), random)])) as Record<Track, string[]>;
    const state: CkState = {
      ship: 0, attacked: false, desert: s.board.robber, tracks: {}, knights: {}, walls: [], metro: {}, defender: {}, vp: {}, decks, progress: {},
      turn: freshTurn(), upgradeNext: false
    };
    for (const p of s.players) { state.tracks[p.id] = { trade: 0, politics: 0, science: 0 }; state.progress[p.id] = []; }
    s.moduleState[CK] = state; s.deck = []; s.board.robber = ''; syncKnights(s);
  }

  rollDice(s: GameState, random: Random): number[] {
    const state = ck(s); const alchemy = state.turn.alchemy; state.turn.alchemy = undefined;
    const [red, yellow] = alchemy ?? productionDice(s, random);
    return [red!, yellow!, 1 + random.int(GAME_RULES.diceSides)];
  }
  afterRoll(s: GameState, dice: number[]): void {
    const state = ck(s); state.turn.before = Object.fromEntries(s.players.map(p => [p.id, sumHand(p.hand)]));
    const event = dice[CK_RULES.eventDie]; if (event === undefined) return;
    const track = CK_RULES.eventTracks[event];
    if (!track) { state.ship++; if (state.ship >= CK_RULES.barbarianSteps) barbarianAttack(s); return; }
    for (const p of fromActive(s)) {
      const reached = level(s, p, track);
      if (reached >= 1 && dice[CK_RULES.redDie]! <= reached + CK_RULES.drawRange) drawProgress(s, p, track);
    }
    enforceHandLimit(s);
  }
  afterProduction(s: GameState): void {
    const before = ck(s).turn.before;
    for (const p of s.players) if (level(s, p, 'science') >= CK_RULES.abilityLevel && before[p.id] === sumHand(p.hand) && resources(s).some(r => amount(s.bank, r) > 0)) addPending(s, 'ckFree', p.id);
  }
  cityYield(_s: GameState, terrain: string): string[] | undefined { return CK_RULES.cityYield[terrain]; }
  discardThreshold(s: GameState, p: Player): number { return s.settings.discardLimit + CK_RULES.wallHandBonus * wallsOf(s, p); }
  bankRate(s: GameState, p: Player, give: string): number | undefined {
    const state = ck(s); const merchantHex = state.merchant?.owner === p.id ? s.board.hexes[state.merchant.hex] : undefined;
    const merchantCard = merchantHex ? resources(s).find(r => r === merchantHex.terrain) : undefined;
    if (state.turn.fleet === give || (merchantCard && merchantCard === give)) return CK_RULES.merchantRate;
    return commodities(s).includes(give) && level(s, p, 'trade') >= CK_RULES.abilityLevel ? CK_RULES.tradeRate : undefined;
  }
  robberActive(s: GameState): boolean { return ck(s).attacked; }
  canEndTurn(s: GameState): boolean { return hand(s, active(s)).length <= CK_RULES.progressHandLimit; }
  targetScore(): number { return CK_RULES.targetScore; }
  awards() { return { longestRoad: true, largestArmy: false }; }
  points(s: GameState, p: Player): number { return totalVictoryPoints(s, p); }

  beforeAction(s: GameState, _actorId: string, action: Action): void {
    if (action.type === 'placeSettlement' && s.phase === 'setupSettlement' && s.setupStep >= s.players.length) ck(s).upgradeNext = true;
    if (s.pending.some(isCkDecision) && !(action.type === 'extension' && settlesDecision(action.command))) fail('Resolve the pending decision first');
  }
  afterAction(s: GameState, _actorId: string, action: Action): void {
    const state = ck(s);
    if (state.upgradeNext && action.type === 'placeSettlement') {
      state.upgradeNext = false; const p = active(s); const v = p.settlements.pop();
      if (v) p.cities.push(v);
    }
    if (action.type === 'endTurn') state.turn = freshTurn();
  }

  /** Cleans every known field; which ones a command needs is checked when it is applied. */
  validateCommand(_command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    for (const key of ['track', 'city', 'vertex', 'from', 'to', 'hex', 'hex2', 'edge', 'card', 'give', 'resource', 'player', 'deck']) if (raw[key] !== undefined) out[key] = str(raw[key]);
    if (raw.level !== undefined) out.level = [1, 2, 3].includes(raw.level as number) ? raw.level : fail('Invalid command');
    if (raw.dice !== undefined) out.dice = Array.isArray(raw.dice) && raw.dice.length === 2 && raw.dice.every(n => Number.isInteger(n) && n >= 1 && n <= 6) ? [...raw.dice as number[]].sort() : fail('Invalid command');
    for (const key of ['remove', 'skip', 'decline']) if (raw[key] === true) out[key] = true;
    if (raw.cards !== undefined) {
      const cards = raw.cards as Record<string, unknown>; const chosen: Hand = {};
      if (!cards || typeof cards !== 'object') fail('Invalid command');
      for (const [id, n] of Object.entries(cards)) { if (!Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > 99) fail('Invalid command'); if (n) chosen[id] = n as number; }
      out.cards = chosen;
    }
    return out;
  }

  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void { applyCommand(s, actorId, command, payload, random); }
  legalActions(s: GameState, playerId: string): Action[] { return legalCommands(s, playerId); }

  projectState(s: GameState, viewerId: string): unknown {
    const { decks, progress, ...open } = structuredClone(ck(s));
    const reveal = s.pending.find(d => d.kind === 'ckTake' && d.player === viewerId);
    const victim = reveal ? player(s, (reveal.data as { victim: string }).victim) : undefined;
    return {
      ...open, progressCounts: Object.fromEntries(Object.entries(progress).map(([id, cards]) => [id, cards.length])),
      deckCounts: Object.fromEntries(TRACKS.map(t => [t, decks[t].length])), progress: progress[viewerId] ?? [],
      reveal: victim ? ((reveal!.data as { kind: string }).kind === 'cards' ? { hand: { ...victim.hand } } : { progress: [...(progress[victim.id] ?? [])] }) : undefined
    };
  }
}
export const citiesKnightsModule = new CitiesKnightsModule();
