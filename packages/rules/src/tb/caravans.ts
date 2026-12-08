import { amount, type Hand } from '../cards.js';
import { baseBlueprint, registerMapDefinition } from '../board.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, GameState, Player } from '../model.js';
import { isLand, active, fail, log, player } from '../util.js';
import { TB, act, int, renumber, str, tbState, type Payload } from './common.js';

/** Merchant Trains. Start sites and the wagon count follow the book's pictures and component list. */
export const CARAVAN_RULES = {
  target: 12, wagons: 22, bidCards: ['wool', 'grain'] as readonly string[], startCorners: [0, 2, 4] as readonly number[],
  buildingBonus: 1, wagonRoadLength: 2, bidKinds: ['tbBid', 'tbWagon'] as readonly string[]
} as const;
export const CARAVAN_SCENARIO = 'caravans';

export interface Wagon { edge: string; from: string; to: string }
export interface CaravanState {
  hole: string; starts: { edge: string; from: string; to: string }[]; wagons: Wagon[]; heads: string[];
  supply: number; collected: boolean; voter?: string;
  /** Bids are shown face up as they are made. */ bids: Record<string, { votes: number; edge: string } | null>;
}
const cs = (s: GameState) => tbState<CaravanState>(s);
const wagonOn = (st: CaravanState, edge: string) => st.wagons.some(w => w.edge === edge);
const incident = (st: CaravanState, v: string) => st.wagons.filter(w => w.from === v || w.to === v).length;

/** Edges a new wagon may take, each with the corner it will face: free starting edges and free edges at an open train head. */
export function wagonSites(s: GameState): { edge: string; from: string; to: string }[] {
  const st = cs(s); if (st.supply < 1) return [];
  const out = st.starts.filter(x => !wagonOn(st, x.edge));
  for (const h of st.heads) for (const id of s.board.vertices[h]!.edges) {
    const e = s.board.edges[id]!; if (wagonOn(st, id) || !e.hexes.some(x => isLand(s.board.hexes[x]!.terrain))) continue;
    out.push({ edge: id, from: h, to: e.a === h ? e.b : e.a });
  }
  return out;
}
function placeWagon(s: GameState, edge: string): void {
  const st = cs(s); const site = wagonSites(s).find(x => x.edge === edge) ?? fail('Cannot place a wagon there');
  const meeting = st.wagons.some(w => w.from === site.to || w.to === site.to);
  st.wagons.push({ edge, from: site.from, to: site.to }); st.supply--;
  st.heads = st.heads.filter(h => h !== site.from && !(meeting && h === site.to));
  if (!meeting) st.heads.push(site.to);
  log(s, 'A wagon joined a merchant train.');
}
const holds = (p: Player, cards: Hand) => Object.entries(cards).every(([id, n]) => amount(p.hand, id) >= n);
const votesOf = (cards: Hand) => Object.values(cards).reduce((a, b) => a + b, 0);

/** Everyone has bid: the most-voted place wins, then the biggest bidder, then the player whose turn it was. */
function settle(s: GameState): void {
  const st = cs(s); const tally = new Map<string, number>();
  for (const b of Object.values(st.bids)) if (b) tally.set(b.edge, (tally.get(b.edge) ?? 0) + b.votes);
  const top = Math.max(0, ...tally.values()); const places = [...tally].filter(([, n]) => n === top && n > 0).map(([e]) => e);
  const bidders = Object.entries(st.bids).filter((x): x is [string, { votes: number; edge: string }] => Boolean(x[1]));
  const most = Math.max(0, ...bidders.map(([, b]) => b.votes)); const leaders = bidders.filter(([, b]) => b.votes === most && most > 0);
  const chooser = leaders.length === 1 ? leaders[0]![0] : st.voter!;
  st.bids = {};
  if (!wagonSites(s).length) return;
  if (places.length === 1) { placeWagon(s, places[0]!); return; }
  s.pending.push({ id: s.nextPendingId++, kind: 'tbWagon', player: chooser });
}

export class CaravansModule extends BaseRuleModule {
  readonly id = TB;
  readonly scenarios = [CARAVAN_SCENARIO];

  initialize(s: GameState): void {
    const hole = Object.values(s.board.hexes).find(h => h.q === 0 && h.r === 0)!;
    const starts = CARAVAN_RULES.startCorners.map(i => {
      const from = hole.vertices[i]!, to = hole.vertices[(i + 1) % 6]!;
      return { edge: `e:${[from, to].sort().join('|')}`, from, to };
    });
    s.moduleState[TB] = { hole: hole.id, starts, wagons: [], heads: [], supply: CARAVAN_RULES.wagons, collected: false, bids: {} } satisfies CaravanState;
    s.board.robber = '';
  }
  targetScore(): number { return CARAVAN_RULES.target; }
  points(s: GameState, p: Player): number {
    const st = cs(s); return [...p.settlements, ...p.cities].filter(v => incident(st, v) >= 2).length * CARAVAN_RULES.buildingBonus;
  }
  edgeLength(s: GameState, p: Player, edge: string): number | undefined {
    return p.roads.includes(edge) && wagonOn(cs(s), edge) ? CARAVAN_RULES.wagonRoadLength : undefined;
  }
  beforeAction(s: GameState, _actorId: string, action: Action): void {
    if (s.pending.some(d => CARAVAN_RULES.bidKinds.includes(d.kind)) && action.type !== 'extension') fail('Finish the voting round first');
  }
  afterAction(s: GameState, actorId: string, action: Action): void {
    const st = cs(s);
    if ((action.type === 'placeSettlement' || action.type === 'upgradeCity') && s.phase === 'action') st.collected = true;
    if (action.type !== 'endTurn' || !st.collected) return;
    st.collected = false; st.voter = actorId;
    if (!wagonSites(s).length) return;
    const from = s.players.findIndex(p => p.id === actorId);
    for (let i = 0; i < s.players.length; i++) s.pending.push({ id: s.nextPendingId++, kind: 'tbBid', player: s.players[(from + i) % s.players.length]!.id });
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    if (command === 'bid') {
      out.edge = str(raw.edge); const cards = (raw.cards ?? {}) as Record<string, unknown>; const hand: Hand = {};
      for (const id of CARAVAN_RULES.bidCards) if (cards[id] !== undefined) { const n = int(cards[id], 20); if (n) hand[id] = n; }
      out.cards = hand;
    } else if (command === 'pass') out.pass = true;
    else if (command === 'placeWagon') out.edge = str(raw.edge);
    else fail('Unknown command');
    return out;
  }
  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown): void {
    const data = (payload ?? {}) as Payload; const p = player(s, actorId); const st = cs(s);
    const owed = (kind: string) => s.pending.find(d => d.kind === kind && d.player === actorId) ?? fail('Nothing to decide');
    const done = (d: { id: number }) => { s.pending = s.pending.filter(x => x.id !== d.id); };
    if (command === 'placeWagon') { const d = owed('tbWagon'); placeWagon(s, str(data.edge)); done(d); return; }
    const d = owed('tbBid');
    if (command === 'bid') {
      const cards = data.cards as Hand; const edge = str(data.edge);
      if (!votesOf(cards) || !holds(p, cards) || !wagonSites(s).some(x => x.edge === edge)) fail('Invalid bid');
      for (const [id, n] of Object.entries(cards)) { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
      st.bids[actorId] = { votes: votesOf(cards), edge }; log(s, `${p.name} bid ${votesOf(cards)} for a wagon.`);
    } else if (command === 'pass') st.bids[actorId] = null;
    else fail('Unknown command');
    done(d);
    if (!s.pending.some(x => x.kind === 'tbBid')) settle(s);
  }
  legalActions(s: GameState, playerId: string): Action[] {
    const p = player(s, playerId); const out: Action[] = [];
    for (const d of s.pending.filter(x => x.player === playerId)) {
      if (d.kind === 'tbWagon') for (const x of wagonSites(s)) out.push(act('placeWagon', { edge: x.edge }));
      if (d.kind !== 'tbBid') continue;
      out.push(act('pass'));
      const options = ([{ wool: 1 }, { grain: 1 }, { wool: 1, grain: 1 }, { wool: 2 }, { grain: 2 }] as Hand[]).filter(c => holds(p, c));
      for (const cards of options) for (const x of wagonSites(s)) out.push(act('bid', { cards, edge: x.edge }));
    }
    return out;
  }
  projectState(s: GameState): unknown { return structuredClone(cs(s)); }
}
export const caravansModule = new CaravansModule();

function caravansBlueprint(seed: number, players: number) {
  const bp = baseBlueprint(seed, players); const desert = bp.hexes.find(h => h.terrain === 'desert')!; const centre = bp.hexes.find(h => h.q === 0 && h.r === 0)!;
  if (desert !== centre) { [desert.terrain, centre.terrain] = [centre.terrain, desert.terrain]; [desert.number, centre.number] = [centre.number, null]; }
  renumber(bp.hexes, seed ^ 0x2e12);
  return bp;
}
registerMapDefinition({ id: 'tb-caravans', name: 'Merchant Trains', description: 'A watering hole in the middle and wagon trains to vote on.', kind: 'random',
  supportedPlayers: [3, 4, 5, 6], expansions: ['tradersBarbarians'], scenario: CARAVAN_SCENARIO }, caravansBlueprint);
