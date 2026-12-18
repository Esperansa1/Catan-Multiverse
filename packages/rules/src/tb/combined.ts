import { amount, handCards, hasCards, sumHand } from '../cards.js';
import { hooksFor } from '../base.js';
import { baseBlueprint, registerMapDefinition, rng, shuffle, type MapBlueprint } from '../board.js';
import { BASE_NUMBERS } from '../constants.js';
import { roadBuildingRoads } from '../engine.js';
import { BaseRuleModule } from '../extensions.js';
import { seededRandom, type Random } from '../random.js';
import type { Action, GameState, Player, Terrain } from '../model.js';
import { active, fail, isLand, log, player } from '../util.js';
import { TB, act, renumber, shuffled, str, tbState, type Payload } from './common.js';
import { applyGold, giveGold, goldActions, goldOf, newGold, validateGold, type GoldState } from './gold.js';

/** Traders & Barbarians (the combined scenario). Wagon board values were read from the book's picture; later upgrade costs and the plaza paths are simplified. */
export const TRADERS_RULES = {
  target: 13, startGold: 5, barbarians: 3, rerollOn: [2, 12] as readonly number[], badRoll: 7,
  /** Per wagon level (0 = unupgraded): movement points, die range to drive off a barbarian (empty = cannot), gold per delivery. */
  levels: [
    { mp: 4, drive: [] as number[], gold: 1 }, { mp: 5, drive: [6], gold: 2 }, { mp: 6, drive: [5, 6], gold: 3 },
    { mp: 7, drive: [4, 5, 6], gold: 4 }, { mp: 7, drive: [3, 4, 5, 6], gold: 5 }
  ] as { mp: number; drive: number[]; gold: number }[],
  upgradeCost: { lumber: 1, wool: 1, ore: 1 } as Record<string, number>, fullBonus: 1, wheatMp: 2,
  moveCost: { bare: 2, own: 1, foreign: 1, barbarian: 2, plaza: 2 }, foreignGold: 1, deliveryPoints: 1,
  commodityHexes: [{ kind: 'quarry', at: [2, -2], wants: ['tools'], gives: ['sand', 'marble'] }, { kind: 'glassworks', at: [0, 2], wants: ['sand'], gives: ['glass', 'tools'] },
    { kind: 'castle', at: [-2, 0], wants: ['marble', 'glass'], gives: ['tools', 'sand'] }] as { kind: string; at: readonly [number, number]; wants: string[]; gives: string[] }[],
  tokensPerKind: 6, wheat: 'grain',
  cards: { knight: 16, roadBuilding: 3, swiftJourney: 3, victoryPoint: 3 } as Record<string, number>,
  landTerrain: ['lumber', 'lumber', 'lumber', 'lumber', 'brick', 'brick', 'brick', 'wool', 'wool', 'wool', 'grain', 'grain', 'grain', 'ore', 'ore', 'ore'] as Terrain[]
} as const;
export const TRADERS_SCENARIO = 'tradersBarbarians';
const hexId = (q: number, r: number) => `h:${q},${r}`;

export interface WagonState { at: string; level: number; load?: string; delivered: number }
export interface TurnState { mp?: number; wheat: boolean; tried: string[]; ended: boolean; swift: boolean }
export interface TradersState extends GoldState {
  barbarians: string[]; commodityHexes: { id: string; kind: string; wants: string[]; gives: string[] }[];
  wagons: Record<string, WagonState>; turn: TurnState; moveDue: boolean; rolls: number;
  /** private */ stacks: Record<string, string[]>; /** private */ deck: string[]; /** private */ discard: string[]; /** private */ cards: Record<string, string[]>;
}
const ts = (s: GameState) => tbState<TradersState>(s);
const fresh = (): TurnState => ({ wheat: false, tried: [], ended: false, swift: false });
const landEdge = (s: GameState, id: string) => s.board.edges[id]!.hexes.some(h => isLand(s.board.hexes[h]!.terrain));
const roadOwner = (s: GameState, edge: string) => s.players.find(p => p.roads.includes(edge));
const pend = (s: GameState, kind: string, playerId: string) => { s.pending.push({ id: s.nextPendingId++, kind, player: playerId }); };
const TB_PENDING = ['tbMoveBarb'];
const vpCards = (s: GameState, p: Player) => (ts(s).cards[p.id] ?? []).filter(c => c === 'victoryPoint').length;
const plazaOf = (s: GameState, vertex: string) => ts(s).commodityHexes.filter(c => s.board.vertices[vertex]!.hexes.includes(c.id));
const mpLeft = (s: GameState, p: Player): number => ts(s).turn.mp ?? TRADERS_RULES.levels[ts(s).wagons[p.id]!.level]!.mp;
/** MP price of one step along an edge, and the gold owed to a road owner. */
function stepCost(s: GameState, p: Player, edge: string): { mp: number; pay?: Player } {
  const owner = roadOwner(s, edge); const rules = TRADERS_RULES.moveCost;
  const base = !owner ? rules.bare : owner.id === p.id ? rules.own : rules.foreign;
  return { mp: base + (ts(s).barbarians.includes(edge) ? rules.barbarian : 0), ...(owner && owner.id !== p.id ? { pay: owner } : {}) };
}
function stealFromRoad(s: GameState, p: Player, edge: string, random?: Random): void {
  const owner = roadOwner(s, edge); if (!owner || owner.id === p.id || !sumHand(owner.hand)) return;
  const card = (random ? handCards(owner.hand)[random.int(sumHand(owner.hand))] : handCards(owner.hand)[0])!;
  owner.hand[card] = amount(owner.hand, card) - 1; p.hand[card] = amount(p.hand, card) + 1; log(s, `${p.name} stole a card from ${owner.name}.`);
}
function drawCard(s: GameState, random?: Random): string | undefined {
  const st = ts(s); if (!st.deck.length) { st.deck = shuffled(st.discard, random); st.discard = []; } return st.deck.shift();
}
const dieOf = (s: GameState, random?: Random): number => { const st = ts(s); return (random ?? seededRandom(s.seed ^ 0x3c3c ^ (st.rolls++ * 6151))).int(6) + 1; };

export class TradersBarbariansModule extends BaseRuleModule {
  readonly id = TB;
  readonly scenarios = [TRADERS_SCENARIO];

  initialize(s: GameState, random: Random): void {
    const chex = TRADERS_RULES.commodityHexes.map(c => ({ id: hexId(c.at[0], c.at[1]), kind: c.kind, wants: c.wants, gives: c.gives }));
    const stacks = Object.fromEntries(chex.map(c => [c.id, shuffled(c.gives.flatMap(g => Array<string>(TRADERS_RULES.tokensPerKind).fill(g)), random)]));
    const near = chex.map(c => Object.values(s.board.edges).find(e => e.hexes.includes(c.id) && e.hexes.length === 2)!.id);
    const st: TradersState = {
      barbarians: near.slice(0, TRADERS_RULES.barbarians), commodityHexes: chex, wagons: {}, turn: fresh(), moveDue: false, rolls: 0, stacks,
      deck: shuffled(Object.entries(TRADERS_RULES.cards).flatMap(([id, n]) => Array<string>(n).fill(id)), random), discard: [],
      cards: Object.fromEntries(s.players.map(p => [p.id, []])), ...newGold(s)
    };
    for (const p of s.players) { st.wagons[p.id] = { at: '', level: 0, delivered: 0 }; giveGold(st, p, TRADERS_RULES.startGold); }
    s.moduleState[TB] = st; s.deck = []; s.board.robber = '';
  }
  targetScore(): number { return TRADERS_RULES.target; }
  awards() { return { longestRoad: false, largestArmy: false }; }
  robberActive(): boolean { return false; }
  /** A 2 or a 12 is rolled again. */
  rollDice(s: GameState, random: Random): number[] {
    let dice: number[]; do dice = [1 + random.int(6), 1 + random.int(6)]; while (TRADERS_RULES.rerollOn.includes(dice[0]! + dice[1]!)); return dice;
  }
  points(s: GameState, p: Player): number {
    const w = ts(s).wagons[p.id]!; return w.delivered * TRADERS_RULES.deliveryPoints + (w.level >= TRADERS_RULES.levels.length - 1 ? TRADERS_RULES.fullBonus : 0);
  }
  /** Victory point cards stay hidden but count toward the win. */
  winCheck(s: GameState, p: Player): boolean { return p.victoryPoints + vpCards(s, p) >= TRADERS_RULES.target; }
  afterRoll(s: GameState, dice: number[]): void { ts(s).moveDue = dice.reduce((a, b) => a + b, 0) === TRADERS_RULES.badRoll; }

  beforeAction(s: GameState, _actorId: string, action: Action): void {
    if (s.pending.some(d => TB_PENDING.includes(d.kind)) && action.type !== 'extension' && action.type !== 'discard') fail('Resolve the pending decision first');
  }
  afterAction(s: GameState, actorId: string, action: Action): void {
    const st = ts(s);
    if (action.type === 'placeSettlement' && s.phase === 'setupRoad' && s.setupStep >= s.players.length) {
      const p = player(s, actorId); const v = p.settlements.pop(); if (v) { p.cities.push(v); st.wagons[p.id]!.at = v; }
    }
    if (st.moveDue && s.phase === 'action' && !s.pending.some(d => d.kind === 'discard')) { st.moveDue = false; pend(s, 'tbMoveBarb', active(s).id); }
    if (action.type === 'endTurn') { st.turn = fresh(); st.spent = 0; }
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    if (command === 'moveBarbarian' || command === 'driveOff') { out.from = str(raw.from); out.to = str(raw.to); }
    else if (command === 'moveWagon') out.to = str(raw.to);
    else if (command === 'enterPlaza') out.hex = str(raw.hex);
    else if (command === 'playCard') out.card = str(raw.card);
    else if (['buyCard', 'upgradeWagon', 'wagonWheat'].includes(command)) return out;
    else return validateGold(command, raw) ?? fail('Unknown command');
    return out;
  }
  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const st = ts(s); const w = st.wagons[actorId]!;
    if (command === 'moveBarbarian') {
      const d = s.pending.find(x => x.kind === 'tbMoveBarb' && x.player === actorId); const from = str(data.from), to = str(data.to);
      if (d) { if (!st.barbarians.includes(from) || st.barbarians.includes(to) || !landEdge(s, to)) fail('Illegal barbarian move'); s.pending = s.pending.filter(x => x.id !== d.id); }
      else fail('Nothing to decide');
      st.barbarians[st.barbarians.indexOf(from)] = to; stealFromRoad(s, p, to, random); return;
    }
    if (active(s).id !== actorId || s.phase !== 'action' || s.pending.some(d => TB_PENDING.includes(d.kind))) fail('Not your action phase');
    const level = TRADERS_RULES.levels[w.level]!;
    switch (command) {
      case 'buyCard': {
        const cost = hooksFor(s).cost(s, p, 'development'); if (!hasCards(p.hand, cost)) fail('Cannot buy a card');
        const card = drawCard(s, random) ?? fail('No cards left');
        for (const [id, n] of Object.entries(cost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
        st.cards[actorId]!.push(card); log(s, `${p.name} bought a development card.`); return;
      }
      case 'playCard': {
        const card = str(data.card); const hold = st.cards[actorId]!; if (card === 'victoryPoint' || !hold.includes(card)) fail('Cannot play that card');
        hold.splice(hold.indexOf(card), 1); st.discard.push(card);
        if (card === 'knight') pend(s, 'tbMoveBarb', actorId);
        else if (card === 'roadBuilding') s.freeRoads = roadBuildingRoads(p);
        else { st.turn.swift = true; st.turn.mp = level.mp; st.turn.ended = false; }
        log(s, `${p.name} played a card.`); return;
      }
      case 'upgradeWagon': {
        if (w.level >= TRADERS_RULES.levels.length - 1 || !hasCards(p.hand, TRADERS_RULES.upgradeCost)) fail('Cannot upgrade');
        for (const [id, n] of Object.entries(TRADERS_RULES.upgradeCost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
        w.level++; log(s, `${p.name} upgraded a wagon.`); return;
      }
      case 'wagonWheat': {
        if (st.turn.wheat || amount(p.hand, TRADERS_RULES.wheat) < 1) fail('Cannot spend wheat');
        p.hand[TRADERS_RULES.wheat] = amount(p.hand, TRADERS_RULES.wheat) - 1; s.bank[TRADERS_RULES.wheat] = amount(s.bank, TRADERS_RULES.wheat) + 1;
        st.turn.wheat = true; st.turn.mp = mpLeft(s, p) + TRADERS_RULES.wheatMp; return;
      }
      case 'moveWagon': {
        const to = str(data.to); const edge = wagonEdges(s, p).find(e => e.to === to) ?? fail('Cannot move there');
        if (st.turn.ended || edge.mp > mpLeft(s, p) || (edge.pay && goldOf(st, p) < TRADERS_RULES.foreignGold)) fail('Not enough movement');
        st.turn.mp = mpLeft(s, p) - edge.mp;
        if (edge.pay) { st.gold[p.id] = goldOf(st, p) - TRADERS_RULES.foreignGold; giveGold(st, edge.pay, TRADERS_RULES.foreignGold); st.supply += 0; }
        w.at = to; return;
      }
      case 'enterPlaza': {
        const c = plazaOf(s, w.at).find(x => x.id === str(data.hex)); const cost = TRADERS_RULES.moveCost.plaza;
        if (!c || st.turn.ended || cost > mpLeft(s, p)) fail('Cannot enter that plaza');
        st.turn.mp = mpLeft(s, p) - cost; st.turn.ended = true;
        if (w.load && c.wants.includes(w.load)) { w.delivered++; w.load = undefined; giveGold(st, p, level.gold); log(s, `${p.name} delivered a commodity.`); }
        if (!w.load && st.stacks[c.id]!.length) w.load = st.stacks[c.id]!.shift(); return;
      }
      case 'driveOff': {
        const from = str(data.from), to = str(data.to);
        if (!level.drive.length || st.turn.tried.includes(from) || !st.barbarians.includes(from) || st.barbarians.includes(to) || !landEdge(s, to)
          || !s.board.vertices[w.at]!.edges.includes(from)) fail('Cannot drive that barbarian off');
        st.turn.tried.push(from);
        if (level.drive.includes(dieOf(s, random))) { st.barbarians[st.barbarians.indexOf(from)] = to; log(s, `${p.name} drove off a barbarian.`); } else log(s, `${p.name} failed to drive off a barbarian.`);
        return;
      }
    }
    if (!applyGold(s, st, p, command, data)) fail('Unknown command');
  }

  legalActions(s: GameState, playerId: string): Action[] {
    const p = player(s, playerId); const st = ts(s); const out: Action[] = [];
    if (s.pending.some(d => d.kind === 'tbMoveBarb' && d.player === playerId))
      for (const from of st.barbarians) for (const to of Object.keys(s.board.edges)) if (landEdge(s, to) && !st.barbarians.includes(to)) out.push(act('moveBarbarian', { from, to }));
    if (s.pending.some(d => TB_PENDING.includes(d.kind)) || active(s).id !== playerId || s.phase !== 'action') return out;
    const w = st.wagons[playerId]!; const level = TRADERS_RULES.levels[w.level]!;
    if (hasCards(p.hand, hooksFor(s).cost(s, p, 'development')) && st.deck.length + st.discard.length) out.push(act('buyCard'));
    for (const card of new Set(st.cards[playerId]!)) if (card !== 'victoryPoint') out.push(act('playCard', { card }));
    if (w.level < TRADERS_RULES.levels.length - 1 && hasCards(p.hand, TRADERS_RULES.upgradeCost)) out.push(act('upgradeWagon'));
    if (!st.turn.wheat && amount(p.hand, TRADERS_RULES.wheat) > 0) out.push(act('wagonWheat'));
    if (w.at && !st.turn.ended) {
      for (const e of wagonEdges(s, p)) if (e.mp <= mpLeft(s, p) && (!e.pay || goldOf(st, p) >= TRADERS_RULES.foreignGold)) out.push(act('moveWagon', { to: e.to }));
      for (const c of plazaOf(s, w.at)) if (TRADERS_RULES.moveCost.plaza <= mpLeft(s, p)) out.push(act('enterPlaza', { hex: c.id }));
      if (level.drive.length) for (const from of st.barbarians) if (!st.turn.tried.includes(from) && s.board.vertices[w.at]!.edges.includes(from))
        for (const to of Object.keys(s.board.edges)) if (landEdge(s, to) && !st.barbarians.includes(to)) out.push(act('driveOff', { from, to }));
    }
    out.push(...goldActions(s, st, p));
    return out;
  }
  projectState(s: GameState, viewerId: string): unknown {
    const { stacks, deck, discard, cards, ...open } = structuredClone(ts(s));
    return { ...open, stackCounts: Object.fromEntries(Object.entries(stacks).map(([k, v]) => [k, v.length])), deckCount: deck.length + discard.length,
      cardCounts: Object.fromEntries(Object.entries(cards).map(([k, v]) => [k, v.length])), cards: cards[viewerId] ?? [] };
  }
}
/** Corners a wagon can step to from where it stands, with the cost of that step. */
export function wagonEdges(s: GameState, p: Player): { to: string; edge: string; mp: number; pay?: Player }[] {
  const at = ts(s).wagons[p.id]!.at; if (!at) return [];
  return s.board.vertices[at]!.edges.filter(e => landEdge(s, e)).map(edge => {
    const e = s.board.edges[edge]!; return { to: e.a === at ? e.b : e.a, edge, ...stepCost(s, p, edge) };
  });
}
export const tradersBarbariansModule = new TradersBarbariansModule();

function tradersBlueprint(seed: number, players: number): MapBlueprint {
  void players; const base = baseBlueprint(seed, players); const random = rng(seed ^ 0x7ba7);
  const keys = new Set(TRADERS_RULES.commodityHexes.map(c => hexId(c.at[0], c.at[1])));
  const land = shuffle([...TRADERS_RULES.landTerrain], random); const numbers = shuffle<number>(BASE_NUMBERS.filter(n => n !== 2 && n !== 12), random);
  let i = 0;
  const hexes = base.hexes.map(h => keys.has(hexId(h.q, h.r)) ? { q: h.q, r: h.r, terrain: 'desert' as Terrain, number: null }
    : { q: h.q, r: h.r, terrain: land[i]!, number: numbers[i++]! });
  renumber(hexes, seed ^ 0x2e13);
  return { hexes, distributeBaseHarbors: true };
}
registerMapDefinition({ id: 'tb-traders', name: 'Traders & Barbarians', description: 'Three commodity hexes, wagons to upgrade and barbarians on the edges.', kind: 'random',
  supportedPlayers: [3, 4, 5, 6], expansions: ['tradersBarbarians'], scenario: TRADERS_SCENARIO }, tradersBlueprint);
