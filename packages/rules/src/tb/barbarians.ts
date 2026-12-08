import { amount, handCards, hasCards, sumHand } from '../cards.js';
import { hooksFor } from '../base.js';
import { registerMapDefinition, rng, shuffle, type MapBlueprint } from '../board.js';
import { BaseRuleModule } from '../extensions.js';
import { seededRandom, type Random } from '../random.js';
import type { Action, GameState, Player, Terrain } from '../model.js';
import { active, fail, isLand, log, player } from '../util.js';
import { TB, act, shuffled, str, tbState, type Payload } from './common.js';
import { applyGold, giveGold, goldActions, newGold, validateGold, type GoldState } from './gold.js';

/** Barbarian Attack. Map layout, numbers and card counts are read from the book's setup picture and component lists. */
export const BARB_RULES = {
  target: 12, knightsEach: 6, barbarians: 36, hexCapacity: 3, perAttack: 3, startOn: [2, 12] as readonly number[], badRoll: 7,
  reach: 3, wheatReach: 5, prisonersPerPoint: 2, lossGold: 3, tieGold: 3, treasonGold: 2, wheat: 'grain',
  cards: { capture: 4, knighthood: 14, swift: 4, treason: 4 } as Record<string, number>,
  /** Coastal hexes clockwise from the 4 beside the castle: [q, r, number]. The castle and the desert have none. */
  coast: [[-2, 1, 4], [-2, 0, 12], [-1, -1, 9], [0, -2, 3], [1, -2, 8], [2, -2, 0], [2, -1, 10], [2, 0, 11], [1, 1, 5], [0, 2, 2], [-1, 2, 6], [-2, 2, 0]] as [number, number, number][],
  castle: [-2, 2] as [number, number],
  inner: [[0, -1, 4], [1, -1, 5], [-1, 0, 6], [0, 0, 10], [1, 0, 8], [-1, 1, 9], [0, 1, 3]] as [number, number, number][],
  coastTerrain: ['brick', 'brick', 'lumber', 'lumber', 'wool', 'wool', 'wool', 'grain', 'grain', 'ore'] as Terrain[],
  innerTerrain: ['brick', 'lumber', 'wool', 'grain', 'grain', 'ore', 'ore'] as Terrain[],
  pendingKinds: ['tbPlace', 'tbCapture', 'tbTreason', 'tbSteal'] as readonly string[]
} as const;
export const BARB_SCENARIO = 'barbarianAttack';
const hexId = (q: number, r: number) => `h:${q},${r}`;

export interface BarbState extends GoldState {
  castle: string; coast: string[]; barb: Record<string, number>; conquered: string[]; reserve: number;
  knights: Record<string, string>; moved: string[]; prisoners: Record<string, number>;
  /** private */ deck: string[]; /** private */ discard: string[];
  rolls: number; stealDue: boolean;
}
const bs = (s: GameState) => tbState<BarbState>(s);
const hexEdges = (s: GameState, hex: string) => Object.values(s.board.edges).filter(e => e.hexes.includes(hex)).map(e => e.id);
const landEdge = (s: GameState, id: string) => s.board.edges[id]!.hexes.some(h => isLand(s.board.hexes[h]!.terrain));
const knightsOn = (st: BarbState, owner: string) => Object.entries(st.knights).filter(([, o]) => o === owner).map(([e]) => e);
const castleEdges = (s: GameState) => hexEdges(s, bs(s).castle);
/** The three orientations an edge can have; the die pairs 1/6, 2/5 and 3/4 name them. */
export function orientation(s: GameState, edge: string): number {
  const e = s.board.edges[edge]!; const a = s.board.vertices[e.a]!, b = s.board.vertices[e.b]!;
  const angle = ((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) % 180 + 180) % 180;
  return Math.round(angle / 60) % 3;
}
const lossClass = (die: number): number => ({ 1: 0, 6: 0, 2: 1, 5: 1, 3: 2, 4: 2 } as Record<number, number>)[die]!;
export const conqueredBuildings = (s: GameState, p: Player): string[] =>
  [...p.settlements, ...p.cities].filter(v => s.board.vertices[v]!.hexes.every(h => bs(s).conquered.includes(h)));
const hexByNumber = (s: GameState, n: number) => bs(s).coast.find(h => s.board.hexes[h]!.number === n);

/** Dice come from the server's random source; a game run without one (tests, replays) uses a fixed sequence from the seed. */
function roller(s: GameState, random?: Random): () => number {
  const st = bs(s); const source = random ?? seededRandom(s.seed ^ 0x6b61 ^ (st.rolls++ * 7919));
  return () => 2 + source.int(6) + source.int(6);
}
const dieOf = (s: GameState, random?: Random) => { const st = bs(s); const source = random ?? seededRandom(s.seed ^ 0x7d1e ^ (st.rolls++ * 104729)); return () => 1 + source.int(6); };

function addBarbarian(st: BarbState, hex: string): void {
  st.barb[hex] = (st.barb[hex] ?? 0) + 1; st.reserve--;
  if (st.barb[hex]! >= BARB_RULES.hexCapacity && !st.conquered.includes(hex)) st.conquered.push(hex);
}
const removeBarbarian = (st: BarbState, hex: string): void => {
  st.barb[hex] = Math.max(0, (st.barb[hex] ?? 0) - 1);
  if (st.barb[hex]! < BARB_RULES.hexCapacity) st.conquered = st.conquered.filter(h => h !== hex);
};
/** Up to three landings on different coastal numbers; sevens and repeats are rolled again. */
function attack(s: GameState, random?: Random): void {
  const st = bs(s); const roll = roller(s, random); const used: number[] = [];
  for (let step = 0; step < BARB_RULES.perAttack && st.reserve > 0; step++) {
    let total = roll(); for (let guard = 0; guard < 100 && (total === BARB_RULES.badRoll || used.includes(total)); guard++) total = roll();
    used.push(total); const hex = hexByNumber(s, total);
    if (hex && (st.barb[hex] ?? 0) < BARB_RULES.hexCapacity) { addBarbarian(st, hex); log(s, `Barbarians landed on the ${total}.`); }
  }
}
/** Players ordered from the highest roll down, rerolling ties among themselves. */
function rankByRoll(ids: string[], roll: () => number): string[] {
  const rolled = ids.map(id => ({ id, n: roll() })); const out: string[] = [];
  for (const n of [...new Set(rolled.map(r => r.n))].sort((a, b) => b - a)) {
    const group = rolled.filter(r => r.n === n).map(r => r.id); out.push(...(group.length > 1 ? rankByRoll(group, roll) : group));
  }
  return out;
}
function expel(s: GameState, random?: Random): void {
  const st = bs(s); const roll = roller(s, random); const die = dieOf(s, random);
  for (const hex of st.coast) {
    const b = st.barb[hex] ?? 0; if (b < 1) continue;
    const on = hexEdges(s, hex).filter(e => st.knights[e]); if (on.length <= b) continue;
    const involved = [...new Set(on.map(e => st.knights[e]!))]; const count = (id: string) => on.filter(e => st.knights[e] === id).length;
    const gain = (id: string, prisoners: number, gold: number) => { const p = player(s, id); st.prisoners[id] = (st.prisoners[id] ?? 0) + prisoners; if (gold) giveGold(st, p, gold); };
    if (involved.length === 1) gain(involved[0]!, b, 0);
    else if (b >= involved.length) {
      for (const id of involved) gain(id, 1, 0);
      const rest = b - involved.length;
      if (rest > 0) {
        const most = Math.max(...involved.map(count)); const leaders = involved.filter(id => count(id) === most);
        const order = leaders.length === 1 ? leaders : rankByRoll(leaders, roll);
        gain(order[0]!, rest, 0); for (const id of order.slice(1)) gain(id, 0, BARB_RULES.tieGold);
      }
    } else rankByRoll(involved, roll).forEach((id, i) => gain(id, i < b ? 1 : 0, i < b ? 0 : BARB_RULES.tieGold));
    log(s, `Knights defeated the barbarians on a coastal hex.`);
    st.barb[hex] = 0; st.conquered = st.conquered.filter(h => h !== hex);
    const hit = lossClass(die());
    for (const e of on) if (orientation(s, e) === hit) { const owner = st.knights[e]!; delete st.knights[e]; giveGold(st, player(s, owner), BARB_RULES.lossGold); }
  }
}
function draw(s: GameState, random?: Random): string | undefined {
  const st = bs(s); if (!st.deck.length) { st.deck = shuffled(st.discard, random); st.discard = []; }
  return st.deck.shift();
}
const free = (s: GameState, p: Player) => knightsOn(bs(s), p.id).length < BARB_RULES.knightsEach;
const placeSpots = (s: GameState, p: Player, castle: boolean): string[] =>
  !free(s, p) ? [] : (castle ? castleEdges(s) : Object.keys(s.board.edges).filter(e => landEdge(s, e))).filter(e => !bs(s).knights[e]);
const pend = (s: GameState, kind: string, playerId: string, data?: unknown) => { s.pending.push({ id: s.nextPendingId++, kind, player: playerId, ...(data !== undefined ? { data } : {}) }); };
const barbHexes = (s: GameState) => bs(s).coast.filter(h => (bs(s).barb[h] ?? 0) > 0);

/** A development card is played the moment it is bought. A card that cannot do anything is discarded (a Capture draws again). */
function playCard(s: GameState, p: Player, random?: Random): void {
  const st = bs(s);
  for (let guard = 0; guard < 40; guard++) {
    const card = draw(s, random); if (!card) return; st.discard.push(card);
    if (card === 'capture') { if (barbHexes(s).length) { pend(s, 'tbCapture', p.id); return; } continue; }
    if (card === 'knighthood' || card === 'swift') { if (placeSpots(s, p, card === 'knighthood').length) pend(s, 'tbPlace', p.id, { castle: card === 'knighthood' }); return; }
    giveGold(st, p, BARB_RULES.treasonGold); if (treasonMoves(s, []).length) pend(s, 'tbTreason', p.id, { sources: [], moved: 0 }); return;
  }
}
/** One barbarian move of the Treason card: from a hex not yet used (or the supply when none qualifies) to another unconquered coastal hex. */
function treasonMoves(s: GameState, sources: string[]): { from: string; to: string }[] {
  const st = bs(s); const out: { from: string; to: string }[] = [];
  const open = barbHexes(s).filter(h => !sources.includes(h)); const from = open.length ? open : (st.reserve > 0 ? ['supply'] : []);
  for (const f of from) for (const to of st.coast) if (to !== f && !sources.includes(to) && !st.conquered.includes(to)) out.push({ from: f, to });
  return out;
}
/** Edges a knight can walk to, with the steps each takes. Knights ignore roads, buildings and other knights on the way. */
function distances(s: GameState, from: string, steps: number): Map<string, number> {
  const seen = new Map([[from, 0]]); const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!; if (seen.get(id)! >= steps) continue; const e = s.board.edges[id]!;
    for (const v of [e.a, e.b]) for (const next of s.board.vertices[v]!.edges) if (!seen.has(next) && landEdge(s, next)) { seen.set(next, seen.get(id)! + 1); queue.push(next); }
  }
  seen.delete(from); return seen;
}
const barbPending = (s: GameState) => s.pending.filter(d => BARB_RULES.pendingKinds.includes(d.kind));

export class BarbarianAttackModule extends BaseRuleModule {
  readonly id = TB;
  readonly scenarios = [BARB_SCENARIO];

  initialize(s: GameState, random: Random): void {
    const coast = BARB_RULES.coast.map(([q, r]) => hexId(q, r)); const barb: Record<string, number> = {};
    const st: BarbState = {
      castle: hexId(...BARB_RULES.castle), coast, barb, conquered: [], reserve: BARB_RULES.barbarians, knights: {}, moved: [], prisoners: {},
      deck: shuffled(Object.entries(BARB_RULES.cards).flatMap(([id, n]) => Array<string>(n).fill(id)), random), discard: [], rolls: 0, stealDue: false, ...newGold(s)
    };
    s.moduleState[TB] = st;
    for (const n of BARB_RULES.startOn) { const h = hexByNumber(s, n)!; st.barb[h] = 1; st.reserve--; }
    s.deck = []; s.board.robber = '';
  }
  targetScore(): number { return BARB_RULES.target; }
  awards() { return { longestRoad: true, largestArmy: false }; }
  robberActive(): boolean { return false; }
  hexProduces(s: GameState, hex: string): boolean { return !bs(s).conquered.includes(hex); }
  portActive(s: GameState, vertex: string): boolean { return !s.board.vertices[vertex]!.hexes.every(h => bs(s).conquered.includes(h)); }
  vertexAllowed(s: GameState, vertex: string): boolean { return !s.board.vertices[vertex]!.hexes.some(h => bs(s).conquered.includes(h)); }
  edgeOccupied(s: GameState, edge: string): boolean { return s.board.edges[edge]!.hexes.some(h => bs(s).conquered.includes(h)); }
  canEndTurn(s: GameState): boolean { return !knightsOn(bs(s), active(s).id).some(e => castleEdges(s).includes(e)); }
  points(s: GameState, p: Player): number {
    const lost = conqueredBuildings(s, p).reduce((n, v) => n + (p.cities.includes(v) ? 2 : 1), 0);
    return Math.floor((bs(s).prisoners[p.id] ?? 0) / BARB_RULES.prisonersPerPoint) - lost;
  }
  afterRoll(s: GameState, dice: number[]): void { bs(s).stealDue = dice.reduce((a, b) => a + b, 0) === BARB_RULES.badRoll; }

  beforeAction(s: GameState, _actorId: string, action: Action): void {
    if (barbPending(s).length && action.type !== 'extension' && action.type !== 'discard') fail('Resolve the pending decision first');
  }
  afterAction(s: GameState, actorId: string, action: Action, random?: Random): void {
    const st = bs(s);
    if (action.type === 'placeSettlement' && s.phase === 'setupRoad' && s.setupStep >= s.players.length) {
      const p = player(s, actorId); const v = p.settlements.pop(); if (v) p.cities.push(v);
    }
    if ((action.type === 'placeSettlement' || action.type === 'upgradeCity') && s.phase === 'action') attack(s, random);
    if (st.stealDue && s.phase === 'action' && !s.pending.some(d => d.kind === 'discard')) {
      st.stealDue = false; const me = active(s);
      if (s.players.some(o => o.id !== me.id && sumHand(o.hand) > 0)) pend(s, 'tbSteal', me.id);
    }
    if (action.type === 'endTurn') { st.moved = []; st.spent = 0; expel(s, random); }
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    if (['placeKnight'].includes(command)) out.edge = str(raw.edge);
    else if (command === 'capture') out.hex = str(raw.hex);
    else if (command === 'moveBarbarian') { out.from = str(raw.from); out.to = str(raw.to); }
    else if (command === 'stealFrom') out.victim = str(raw.victim);
    else if (command === 'moveKnight') { out.from = str(raw.from); out.to = str(raw.to); if (raw.wheat === true) out.wheat = true; }
    else if (command === 'buyCard') return out;
    else return validateGold(command, raw) ?? fail('Unknown command');
    return out;
  }
  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const st = bs(s);
    const owed = (kind: string) => s.pending.find(d => d.kind === kind && d.player === actorId) ?? fail('Nothing to decide');
    const done = (d: { id: number }) => { s.pending = s.pending.filter(x => x.id !== d.id); };
    switch (command) {
      case 'placeKnight': {
        const d = owed('tbPlace'); const edge = str(data.edge);
        if (!placeSpots(s, p, (d.data as { castle: boolean }).castle).includes(edge)) fail('Cannot place a knight there');
        st.knights[edge] = actorId; done(d); log(s, `${p.name} placed a knight.`); return;
      }
      case 'capture': {
        const d = owed('tbCapture'); const hex = str(data.hex); if (!barbHexes(s).includes(hex)) fail('No barbarian there');
        removeBarbarian(st, hex); st.prisoners[actorId] = (st.prisoners[actorId] ?? 0) + 1; done(d); log(s, `${p.name} captured a barbarian.`); return;
      }
      case 'moveBarbarian': {
        const d = owed('tbTreason'); const { sources, moved } = d.data as { sources: string[]; moved: number }; const from = str(data.from), to = str(data.to);
        if (!treasonMoves(s, sources).some(m => m.from === from && m.to === to)) fail('Illegal barbarian move');
        if (from === 'supply') st.reserve--; else { removeBarbarian(st, from); st.reserve--; }
        addBarbarian(st, to); done(d);
        const next = from === 'supply' ? sources : [...sources, from];
        if (moved < 1 && treasonMoves(s, next).length) pend(s, 'tbTreason', actorId, { sources: next, moved: moved + 1 });
        return;
      }
      case 'stealFrom': {
        const d = owed('tbSteal'); const victim = player(s, str(data.victim));
        if (victim.id === actorId || !sumHand(victim.hand)) fail('Choose a player with cards');
        const card = random ? handCards(victim.hand)[random.int(sumHand(victim.hand))] : data.stolen as string;
        if (!card || amount(victim.hand, card) < 1) fail('Invalid card');
        victim.hand[card] = amount(victim.hand, card) - 1; p.hand[card] = amount(p.hand, card) + 1; done(d); log(s, `${p.name} stole a card from ${victim.name}.`); return;
      }
    }
    if (active(s).id !== actorId || s.phase !== 'action' || barbPending(s).length) fail('Not your action phase');
    if (command === 'buyCard') {
      const cost = hooksFor(s).cost(s, p, 'development'); if (!hasCards(p.hand, cost) || !(st.deck.length + st.discard.length)) fail('Cannot buy a card');
      for (const [id, n] of Object.entries(cost)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
      log(s, `${p.name} bought a development card.`); playCard(s, p, random); return;
    }
    if (command === 'moveKnight') {
      const from = str(data.from), to = str(data.to);
      if (st.knights[from] !== actorId || st.moved.includes(from) || st.knights[to] || castleEdges(s).includes(to)) fail('Cannot move that knight');
      const d = distances(s, from, BARB_RULES.wheatReach).get(to) ?? Infinity; const wheat = data.wheat === true;
      if (d > (wheat ? BARB_RULES.wheatReach : BARB_RULES.reach) || (wheat && d <= BARB_RULES.reach)) fail('Knight cannot reach that edge');
      if (wheat) { if (amount(p.hand, BARB_RULES.wheat) < 1) fail('You need wheat'); p.hand[BARB_RULES.wheat] = amount(p.hand, BARB_RULES.wheat) - 1; s.bank[BARB_RULES.wheat] = amount(s.bank, BARB_RULES.wheat) + 1; }
      delete st.knights[from]; st.knights[to] = actorId; st.moved.push(to); return;
    }
    if (!applyGold(s, st, p, command, data)) fail('Unknown command');
  }

  legalActions(s: GameState, playerId: string): Action[] {
    const p = player(s, playerId); const st = bs(s); const out: Action[] = [];
    for (const d of s.pending.filter(x => x.player === playerId)) {
      if (d.kind === 'tbPlace') for (const edge of placeSpots(s, p, (d.data as { castle: boolean }).castle)) out.push(act('placeKnight', { edge }));
      if (d.kind === 'tbCapture') for (const hex of barbHexes(s)) out.push(act('capture', { hex }));
      if (d.kind === 'tbTreason') for (const m of treasonMoves(s, (d.data as { sources: string[] }).sources)) out.push(act('moveBarbarian', m));
      if (d.kind === 'tbSteal') for (const o of s.players) if (o.id !== playerId && sumHand(o.hand) > 0) out.push(act('stealFrom', { victim: o.id }));
    }
    if (barbPending(s).length || active(s).id !== playerId || s.phase !== 'action') return out;
    if (hasCards(p.hand, hooksFor(s).cost(s, p, 'development')) && st.deck.length + st.discard.length) out.push(act('buyCard'));
    out.push(...goldActions(s, st, p));
    for (const from of knightsOn(st, playerId)) {
      if (st.moved.includes(from)) continue;
      for (const [to, steps] of distances(s, from, BARB_RULES.wheatReach)) {
        if (st.knights[to] || castleEdges(s).includes(to)) continue;
        if (steps <= BARB_RULES.reach) out.push(act('moveKnight', { from, to }));
        else if (amount(p.hand, BARB_RULES.wheat) > 0) out.push(act('moveKnight', { from, to, wheat: true }));
      }
    }
    return out;
  }
  projectState(s: GameState): unknown { const { deck, discard, ...open } = structuredClone(bs(s)); return { ...open, deckCount: deck.length + discard.length }; }
}
export const barbarianAttackModule = new BarbarianAttackModule();

function barbariansBlueprint(seed: number, players: number): MapBlueprint {
  void players; const random = rng(seed ^ 0xba7b);
  const coastTerrain = shuffle([...BARB_RULES.coastTerrain], random), innerTerrain = shuffle([...BARB_RULES.innerTerrain], random);
  let ci = 0;
  const hexes = [
    ...BARB_RULES.coast.map(([q, r, n]) => ({ q, r, terrain: (n === 0 ? 'desert' : coastTerrain[ci++]!) as Terrain, number: n === 0 ? null : n })),
    ...BARB_RULES.inner.map(([q, r, n], i) => ({ q, r, terrain: innerTerrain[i]!, number: n }))
  ];
  return { hexes, distributeBaseHarbors: true, robberHex: { q: BARB_RULES.castle[0], r: BARB_RULES.castle[1] } };
}
registerMapDefinition({ id: 'tb-barbarians', name: 'Barbarian Attack', description: 'A castle, a coast under attack and knights standing on the edges.', kind: 'random',
  supportedPlayers: [3, 4], expansions: ['tradersBarbarians'], scenario: BARB_SCENARIO }, barbariansBlueprint);
