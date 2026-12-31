import { amount, sumHand } from '../cards.js';
import { baseBlueprint, registerMapDefinition, rng, shuffle } from '../board.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { gain, moveCards, randomCard } from '../hands.js';
import { str, type Payload } from '../payload.js';
import { renumber } from '../renumber.js';
import { active, fail, fromActive, log, player, shuffled } from '../util.js';
import { visiblePoints } from '../base.js';
import { legalRoadEdges } from '../engine.js';
import { TB, act, buildingWeight, cornersOf, int, payments, sameList, takeTokens, tbState } from './common.js';

/** Fishing on Catan. Lake and ground numbers are read from the book's component pictures. */
export const FISH_RULES = {
  target: 10, bootExtra: 1, maxTokens: 7, grounds: 6,
  tokens: { 1: 11, 2: 10, 3: 8 } as Record<number, number>, boot: 0,
  lakeNumbers: [2, 3, 11, 12] as readonly number[], groundNumbers: [4, 5, 6, 8, 9, 10] as readonly number[],
  costs: { removeRobber: 2, steal: 3, resource: 4, road: 5, development: 7 } as Record<string, number>
} as const;
export const FISH_SCENARIO = 'fishermen';

export interface FishGround { cell: string; number: number; vertices: string[] }
export interface FishState {
  lake: string; lakeNumbers: number[]; grounds: FishGround[]; boot?: string;
  /** private */ stack: number[]; /** private */ discard: number[]; /** private */ fish: Record<string, number[]>;
}
const fs = (s: GameState) => tbState<FishState>(s);
const KINDS = Object.keys(FISH_RULES.costs);

/** Draw one token for a player, from the shuffled spent ones once the stack is gone: a fish is kept secret, the boot is shown at once. A player holding the most tokens draws nothing. */
function draw(s: GameState, p: Player, random?: Random): void {
  const f = fs(s);
  if (f.fish[p.id]!.length >= FISH_RULES.maxTokens) return;
  if (!f.stack.length) { f.stack = shuffled(f.discard, random); f.discard = []; }
  const token = f.stack.shift(); if (token === undefined) return;
  if (token === FISH_RULES.boot) { f.boot = p.id; log(s, `${p.name} drew the old boot.`); } else f.fish[p.id]!.push(token);
}
const sources = (s: GameState, total: number): string[][] => {
  const f = fs(s); const out: string[][] = [];
  if (f.lakeNumbers.includes(total) && s.board.robber !== f.lake) out.push(s.board.hexes[f.lake]!.vertices);
  for (const g of f.grounds) if (g.number === total) out.push(g.vertices);
  return out;
};
const touches = (s: GameState, v: string): boolean => {
  const f = fs(s); return s.board.hexes[f.lake]!.vertices.includes(v) || f.grounds.some(g => g.vertices.includes(v));
};
const freeRoadPossible = (s: GameState, id: string): boolean => legalRoadEdges({ ...s, freeRoads: 1 }, id).length > 0;

export class FishermenModule extends BaseRuleModule {
  readonly id = TB;
  readonly scenarios = [FISH_SCENARIO];

  initialize(s: GameState, random: Random): void {
    const lake = Object.values(s.board.hexes).find(h => h.terrain === 'desert')!.id;
    const cells = s.board.frame.map(c => ({ cell: c.id, x: c.x, y: c.y, vertices: cornersOf(c.x, c.y).filter(v => s.board.vertices[v]) }))
      .filter(c => c.vertices.length > 0).sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const offset = random.int(Math.max(1, Math.floor(cells.length / FISH_RULES.grounds)));
    const numbers = shuffled([...FISH_RULES.groundNumbers], random);
    const grounds = Array.from({ length: FISH_RULES.grounds }, (_, i) => cells[(offset + Math.floor(i * cells.length / FISH_RULES.grounds)) % cells.length]!)
      .map((c, i) => ({ cell: c.cell, number: numbers[i]!, vertices: c.vertices }));
    const stack = shuffled([FISH_RULES.boot, ...Object.entries(FISH_RULES.tokens).flatMap(([v, n]) => Array<number>(n).fill(Number(v)))], random);
    s.moduleState[TB] = { lake, lakeNumbers: [...FISH_RULES.lakeNumbers], grounds, stack, discard: [], fish: Object.fromEntries(s.players.map(p => [p.id, []])) } satisfies FishState;
    s.board.robber = '';
  }
  targetScore(): number { return FISH_RULES.target; }
  winCheck(s: GameState, p: Player): boolean { return p.victoryPoints >= s.targetScore + (fs(s).boot === p.id ? FISH_RULES.bootExtra : 0); }
  afterRoll(s: GameState, dice: number[], random?: Random): void {
    const total = dice.reduce((a, b) => a + b, 0); const found = sources(s, total);
    if (!found.length) return;
    for (const p of fromActive(s)) for (const vertices of found) {
      for (let i = buildingWeight(p, vertices); i > 0; i--) draw(s, p, random);
    }
  }
  afterAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    // The second starting settlement earns one token when it touches the lake or a fishing ground.
    if (action.type !== 'placeSettlement' || s.phase !== 'setupRoad' || s.setupStep < s.players.length || !touches(s, action.vertex)) return;
    draw(s, player(s, actorId), random);
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    if (command === 'fish') {
      out.kind = KINDS.includes(raw.kind as string) ? raw.kind : fail('Invalid command');
      out.tokens = Array.isArray(raw.tokens) && raw.tokens.length <= FISH_RULES.maxTokens ? raw.tokens.map(v => int(v, 3)) : fail('Invalid command');
      for (const key of ['victim', 'resource']) if (raw[key] !== undefined) out[key] = str(raw[key]);
    } else if (command === 'giveBoot') out.to = str(raw.to);
    else fail('Unknown command');
    return out;
  }

  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const f = fs(s);
    if (active(s).id !== actorId || !['roll', 'action'].includes(s.phase)) fail('Not your turn');
    if (command === 'giveBoot') {
      const to = player(s, str(data.to));
      if (f.boot !== actorId || to.id === actorId || visiblePoints(s, to) < visiblePoints(s, p)) fail('Cannot give the boot');
      f.boot = to.id; log(s, `${p.name} gave the old boot to ${to.name}.`); return;
    }
    if (command !== 'fish') fail('Unknown command');
    const kind = data.kind as string; const tokens = data.tokens as number[]; const cost = FISH_RULES.costs[kind]!;
    if (!payments(f.fish[actorId]!, cost).some(o => sameList(o, tokens))) fail('Pay exactly enough fish');
    const stop = (): never => fail('That fish action is unavailable');
    switch (kind) {
      case 'removeRobber': if (!s.board.robber) stop(); s.board.robber = ''; log(s, `${p.name} removed the robber.`); break;
      case 'steal': {
        const victim = player(s, str(data.victim)); if (victim.id === actorId || !sumHand(victim.hand)) stop();
        const card = random ? randomCard(victim.hand, random) : data.stolen as string;
        if (!card || amount(victim.hand, card) < 1) stop();
        moveCards(victim.hand, p.hand, card!, 1); log(s, `${p.name} fished a card from ${victim.name}.`); break;
      }
      case 'resource': {
        const r = str(data.resource); if (!Object.hasOwn(p.hand, r) || amount(s.bank, r) < 1) stop();
        gain(s, p, r, 1); log(s, `${p.name} took a resource for fish.`); break;
      }
      case 'road': if (!freeRoadPossible(s, actorId)) stop(); s.freeRoads++; log(s, `${p.name} earned a free road.`); break;
      case 'development': {
        const card = s.deck.shift(); if (!card) stop();
        p.development.push(card!); p.newDevelopment.push(card!); log(s, `${p.name} took a development card for fish.`); break;
      }
    }
    takeTokens(f.fish[actorId]!, tokens); f.discard.push(...tokens);
  }

  legalActions(s: GameState, playerId: string): Action[] {
    if (active(s).id !== playerId || !['roll', 'action'].includes(s.phase)) return [];
    const p = player(s, playerId); const f = fs(s); const out: Action[] = [];
    const mine = f.fish[playerId]!;
    for (const kind of KINDS) {
      const cost = FISH_RULES.costs[kind]!; const options = payments(mine, cost); if (!options.length) continue;
      const extras: Payload[] = kind === 'steal' ? s.players.filter(o => o.id !== playerId && sumHand(o.hand) > 0).map(o => ({ victim: o.id }))
        : kind === 'resource' ? Object.keys(p.hand).filter(r => amount(s.bank, r) > 0).map(r => ({ resource: r }))
        : kind === 'removeRobber' ? (s.board.robber ? [{}] : []) : kind === 'road' ? (freeRoadPossible(s, playerId) ? [{}] : []) : (s.deck.length ? [{}] : []);
      for (const tokens of options) for (const x of extras) out.push(act('fish', { kind, tokens, ...x }));
    }
    if (f.boot === playerId) for (const o of s.players) if (o.id !== playerId && visiblePoints(s, o) >= visiblePoints(s, p)) out.push(act('giveBoot', { to: o.id }));
    return out;
  }

  projectState(s: GameState, viewerId: string): unknown {
    const { stack, discard, fish, ...open } = structuredClone(fs(s));
    return { ...open, fishCounts: Object.fromEntries(Object.entries(fish).map(([id, v]) => [id, v.length])), fish: fish[viewerId] ?? [],
      stackCount: stack.length + discard.length };
  }
}
export const fishermenModule = new FishermenModule();
/** The lake replaces the desert, which the setup places in the inner seven hexes. */
function fishermenBlueprint(seed: number, players: number) {
  const bp = baseBlueprint(seed, players); const random = rng(seed ^ 0x1a4e);
  const inner = (h: { q: number; r: number }) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) <= 1;
  const desert = bp.hexes.find(h => h.terrain === 'desert')!;
  if (!inner(desert)) {
    const target = shuffle(bp.hexes.filter(inner), random)[0]!;
    [desert.terrain, target.terrain] = [target.terrain, desert.terrain]; [desert.number, target.number] = [target.number, null];
  }
  renumber(bp.hexes, seed ^ 0x2e11);
  return bp;
}
registerMapDefinition({ id: 'tb-fishermen', name: 'Fishermen of Catan', description: 'A lake in the middle and six fishing grounds along the coast.', kind: 'random',
  supportedPlayers: [3, 4, 5, 6], expansions: ['tradersBarbarians'], scenario: FISH_SCENARIO }, fishermenBlueprint);
