import { amount, sumHand } from '../cards.js';
import type { GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { handCards } from '../cards.js';
import { GAME_RULES } from '../constants.js';
import { editHex, fail, log, ownsVertex } from '../util.js';
import {
  CK_RULES, ck, commodities, gain, knightCount, knightsOf, move, pay, pending, recruitSpots, resources, startRelocation, syncKnights, act, reach, level
} from './state.js';

type Payload = Record<string, unknown>;
interface Card {
  /** Concrete plays available to the player now (payloads without the card id). */
  options(s: GameState, p: Player): Payload[];
  apply(s: GameState, p: Player, payload: Payload, random?: Random): void;
  /** Cards that may only be played in the roll phase, before rolling. */
  roll?: boolean;
}
const others = (s: GameState, p: Player) => s.players.filter(x => x.id !== p.id);
const buildingHexes = (s: GameState, p: Player) => Object.values(s.board.hexes).filter(h => h.vertices.some(v => ownsVertex(p, v)));
const landHexes = (s: GameState) => Object.values(s.board.hexes).filter(h => h.terrain !== 'sea' && h.terrain !== 'fog');
const harvest = (terrain: string): Card => ({
  options: () => [{}],
  apply(s, p) {
    const hexes = buildingHexes(s, p).filter(h => h.terrain === terrain);
    gain(s, p, terrain, hexes.length * CK_RULES.resourcesPerHarvest);
  }
});
/** Roads with a loose end: one end touches none of the owner's other roads, buildings or knights. */
export function openRoads(s: GameState): { owner: Player; edge: string }[] {
  const out: { owner: Player; edge: string }[] = [];
  for (const owner of s.players) for (const edge of owner.roads) {
    const e = s.board.edges[edge]!;
    const loose = (v: string) => !ownsVertex(owner, v) && !ck(s).knights[v]?.owner.startsWith(owner.id)
      && !s.board.vertices[v]!.edges.some(id => id !== edge && owner.roads.includes(id));
    if (loose(e.a) || loose(e.b)) out.push({ owner, edge });
  }
  return out;
}
const total = (s: GameState, p: Player) => sumHand(p.hand);
const steal = (s: GameState, from: Player, to: Player, random?: Random): void => {
  const cards = handCards(from.hand); if (!cards.length) return;
  const id = cards[random ? random.int(cards.length) : 0]!; move(from.hand, to.hand, id, 1);
};

export const CARDS: Record<string, Card> = {
  alchemy: {
    roll: true,
    options: () => { const out: Payload[] = []; for (let a = 1; a <= GAME_RULES.diceSides; a++) for (let b = a; b <= GAME_RULES.diceSides; b++) out.push({ dice: [a, b] }); return out; },
    apply(s, _p, payload) { const dice = payload.dice as number[]; if (!Array.isArray(dice) || dice.length !== 2) fail('Choose both dice'); ck(s).turn.alchemy = dice; }
  },
  crane: { options: s => ck(s).turn.crane ? [] : [{}], apply(s) { ck(s).turn.crane = true; } },
  engineering: {
    options: (s, p) => wallsOf(s, p) < CK_RULES.wallsMax ? p.cities.filter(c => !ck(s).walls.includes(c)).map(city => ({ city })) : [],
    apply(s, p, payload) { const city = payload.city as string; if (!p.cities.includes(city) || ck(s).walls.includes(city) || wallsOf(s, p) >= CK_RULES.wallsMax) fail('Cannot build a wall'); ck(s).walls.push(city); }
  },
  invention: {
    options: s => {
      const hexes = Object.values(s.board.hexes).filter(h => h.number !== null && !CK_RULES.noNumberSwap.includes(h.number));
      const out: Payload[] = [];
      for (let i = 0; i < hexes.length; i++) for (let j = i + 1; j < hexes.length; j++) if (hexes[i]!.number !== hexes[j]!.number) out.push({ hex: hexes[i]!.id, hex2: hexes[j]!.id });
      return out;
    },
    apply(s, _p, payload) {
      const a = s.board.hexes[payload.hex as string], b = s.board.hexes[payload.hex2 as string];
      if (!a || !b || a === b || a.number === null || b.number === null || CK_RULES.noNumberSwap.includes(a.number) || CK_RULES.noNumberSwap.includes(b.number)) fail('Cannot swap these discs');
      const [na, nb] = [a.number, b.number]; editHex(s, a.id).number = nb; editHex(s, b.id).number = na;
    }
  },
  irrigation: harvest('grain'),
  mining: harvest('ore'),
  medicine: {
    options: (s, p) => p.cities.length < GAME_RULES.maxCities && amount(p.hand, 'grain') >= 1 && amount(p.hand, 'ore') >= 2 ? p.settlements.map(vertex => ({ vertex })) : [],
    apply(s, p, payload) {
      const v = payload.vertex as string; if (!p.settlements.includes(v) || p.cities.length >= GAME_RULES.maxCities) fail('Cannot upgrade here');
      pay(s, p, CK_RULES.medicineCost); p.settlements.splice(p.settlements.indexOf(v), 1); p.cities.push(v);
    }
  },
  roadBuilding: { options: (s, p) => p.roads.length < GAME_RULES.maxRoads ? [{}] : [], apply(s, p) { s.freeRoads = Math.min(CK_RULES.freeRoads, GAME_RULES.maxRoads - p.roads.length); } },
  smithing: { options: (s, p) => knightsOf(s, p.id).length ? [{}] : [], apply(s) { ck(s).turn.freePromotes = CK_RULES.freePromotes; } },
  commercialHarbor: {
    options: (s, p) => {
      const targets = others(s, p).filter(x => commodities(s).some(c => amount(x.hand, c) > 0));
      return targets.length ? resources(s).filter(r => amount(p.hand, r) >= targets.length).map(give => ({ give })) : [];
    },
    apply(s, p, payload) {
      const card = payload.give as string; const targets = others(s, p).filter(x => commodities(s).some(c => amount(x.hand, c) > 0));
      if (!resources(s).includes(card) || amount(p.hand, card) < targets.length || !targets.length) fail('Cannot make these offers');
      for (const t of targets) { move(p.hand, t.hand, card, 1); pending(s, 'ckHarbor', t.id, { from: p.id, card }); }
    }
  },
  guildDues: {
    options: (s, p) => others(s, p).filter(x => x.victoryPoints > p.victoryPoints && total(s, x) > 0).map(x => ({ player: x.id })),
    apply(s, p, payload) { const v = s.players.find(x => x.id === payload.player); if (!v || v.id === p.id || v.victoryPoints <= p.victoryPoints || !total(s, v)) fail('Choose a player with more points'); pending(s, 'ckTake', p.id, { victim: v.id, kind: 'cards' }, Math.min(CK_RULES.guildDues, total(s, v))); }
  },
  merchant: {
    options: (s, p) => buildingHexes(s, p).filter(h => h.terrain !== 'sea' && h.terrain !== 'fog').map(h => ({ hex: h.id })),
    apply(s, p, payload) { const h = s.board.hexes[payload.hex as string]; if (!h || !h.vertices.some(v => ownsVertex(p, v)) || h.terrain === 'sea' || h.terrain === 'fog') fail('Choose a land hex next to your building'); ck(s).merchant = { hex: h.id, owner: p.id }; }
  },
  merchantFleet: { options: s => [...resources(s), ...commodities(s)].map(resource => ({ resource })), apply(s, _p, payload) { const r = payload.resource as string; if (![...resources(s), ...commodities(s)].includes(r)) fail('Choose a card type'); ck(s).turn.fleet = r; } },
  resourceMonopoly: {
    options: s => resources(s).map(resource => ({ resource })),
    apply(s, p, payload) { const r = payload.resource as string; if (!resources(s).includes(r)) fail('Choose a resource'); for (const x of others(s, p)) move(x.hand, p.hand, r, CK_RULES.monopolyResource); }
  },
  tradeMonopoly: {
    options: s => commodities(s).map(resource => ({ resource })),
    apply(s, p, payload) { const r = payload.resource as string; if (!commodities(s).includes(r)) fail('Choose a commodity'); for (const x of others(s, p)) move(x.hand, p.hand, r, CK_RULES.monopolyCommodity); }
  },
  diplomacy: {
    options: s => openRoads(s).map(r => ({ edge: r.edge })),
    apply(s, p, payload) {
      const hit = openRoads(s).find(r => r.edge === payload.edge); if (!hit) fail('Choose an open road');
      hit!.owner.roads.splice(hit!.owner.roads.indexOf(hit!.edge), 1);
      if (hit!.owner.id === p.id) s.freeRoads = Math.min(1, GAME_RULES.maxRoads - p.roads.length);
    }
  },
  espionage: {
    options: (s, p) => others(s, p).filter(x => (ck(s).progress[x.id] ?? []).length > 0).map(x => ({ player: x.id })),
    apply(s, p, payload) { const v = s.players.find(x => x.id === payload.player); if (!v || v.id === p.id || !(ck(s).progress[v.id] ?? []).length) fail('Choose a player with progress cards'); pending(s, 'ckTake', p.id, { victim: v.id, kind: 'progress' }, 1); }
  },
  encouragement: {
    options: (s, p) => knightsOf(s, p.id).length ? [{}] : [],
    apply(s, p) { for (const [v, k] of knightsOf(s, p.id)) if (!k.active) { k.active = true; ck(s).turn.activated.push(v); } }
  },
  intrigue: {
    options: (s, p) => Object.keys(ck(s).knights).filter(v => ck(s).knights[v]!.owner !== p.id && s.board.vertices[v]!.edges.some(id => p.roads.includes(id))).map(vertex => ({ vertex })),
    apply(s, p, payload) {
      const v = payload.vertex as string; const k = ck(s).knights[v];
      if (!k || k.owner === p.id || !s.board.vertices[v]!.edges.some(id => p.roads.includes(id))) fail('Choose an enemy knight next to your route');
      startRelocation(s, v);
    }
  },
  taxation: {
    options: s => ck(s).attacked ? landHexes(s).filter(h => h.id !== s.board.robber).map(h => ({ hex: h.id })) : [],
    apply(s, p, payload, random) {
      const h = s.board.hexes[payload.hex as string];
      if (!ck(s).attacked || !h || h.id === s.board.robber || h.terrain === 'sea' || h.terrain === 'fog') fail('Cannot move the robber there');
      s.board.robber = h!.id;
      for (const x of others(s, p)) if (h!.vertices.some(v => ownsVertex(x, v))) steal(s, x, p, random);
    }
  },
  treason: {
    options: (s, p) => others(s, p).filter(x => knightsOf(s, x.id).length).map(x => ({ player: x.id })),
    apply(s, p, payload) { const v = s.players.find(x => x.id === payload.player); if (!v || v.id === p.id || !knightsOf(s, v.id).length) fail('Choose a player with a knight'); pending(s, 'ckTreason', v.id, { thief: p.id }); }
  },
  wedding: {
    options: () => [{}],
    apply(s, p) { for (const x of others(s, p)) if (x.victoryPoints > p.victoryPoints && total(s, x) > 0) pending(s, 'ckCards', x.id, { mode: 'give', to: p.id }, Math.min(CK_RULES.wedding, total(s, x))); }
  },
  sabotage: {
    options: () => [{}],
    apply(s, p) { for (const x of others(s, p)) if (x.victoryPoints >= p.victoryPoints && Math.floor(total(s, x) / 2) > 0) pending(s, 'ckCards', x.id, { mode: 'discard' }, Math.floor(total(s, x) / 2)); }
  }
};
export const wallsOf = (s: GameState, p: Player): number => p.cities.filter(c => ck(s).walls.includes(c)).length;
export { act, knightCount, level, log, reach, recruitSpots, syncKnights };
