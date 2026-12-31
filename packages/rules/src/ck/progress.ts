import { amount, hasCards, sumHand } from '../cards.js';
import { GAME_RULES } from '../constants.js';
import { grantFreeRoads } from '../engine.js';
import { gain, moveCards, pay, randomCard } from '../hands.js';
import type { Hex, GameState, Player } from '../model.js';
import type { Payload } from '../payload.js';
import { addPending } from '../pending.js';
import type { Random } from '../random.js';
import { editHex, fail, isLand, ownsVertex } from '../util.js';
import { CK_RULES, ck, commodities, knightsOf, resources, startRelocation, wallsOf } from './state.js';

interface Card {
  /** Concrete plays available to the player now (payloads without the card id). */
  options(s: GameState, p: Player): Payload[];
  apply(s: GameState, p: Player, payload: Payload, random?: Random): void;
  /** Cards that may only be played in the roll phase, before rolling. */
  roll?: boolean;
}
const others = (s: GameState, p: Player) => s.players.filter(x => x.id !== p.id);
const hasBuildingAt = (p: Player, hex: Hex) => hex.vertices.some(v => ownsVertex(p, v));
const buildingHexes = (s: GameState, p: Player) => Object.values(s.board.hexes).filter(h => hasBuildingAt(p, h));
const landHexes = (s: GameState) => Object.values(s.board.hexes).filter(h => isLand(h.terrain));
const anyCard = (s: GameState) => [...resources(s), ...commodities(s)];
const holdsCommodity = (s: GameState, p: Player) => commodities(s).some(c => amount(p.hand, c) > 0);
const besideRoad = (s: GameState, p: Player, vertex: string) => s.board.vertices[vertex]!.edges.some(id => p.roads.includes(id));
/** Another player named in a card's payload. */
const chosenPlayer = (s: GameState, p: Player, payload: Payload) => others(s, p).find(x => x.id === payload.player);
const harvest = (terrain: string): Card => ({
  options: () => [{}],
  apply(s, p) {
    const hexes = buildingHexes(s, p).filter(h => h.terrain === terrain);
    gain(s, p, terrain, hexes.length * CK_RULES.resourcesPerHarvest);
  }
});
/** Roads with a loose end: one end touches none of the owner's other roads, buildings or knights. */
function openRoads(s: GameState): { owner: Player; edge: string }[] {
  const out: { owner: Player; edge: string }[] = [];
  for (const owner of s.players) for (const edge of owner.roads) {
    const e = s.board.edges[edge]!;
    const loose = (v: string) => !ownsVertex(owner, v) && !ck(s).knights[v]?.owner.startsWith(owner.id)
      && !s.board.vertices[v]!.edges.some(id => id !== edge && owner.roads.includes(id));
    if (loose(e.a) || loose(e.b)) out.push({ owner, edge });
  }
  return out;
}
const total = (p: Player) => sumHand(p.hand);
const steal = (from: Player, to: Player, random?: Random): void => {
  const card = randomCard(from.hand, random);
  if (card) moveCards(from.hand, to.hand, card, 1);
};

export const CARDS: Record<string, Card> = {
  alchemy: {
    roll: true,
    // The red die also decides who draws progress cards, so it matters which die shows what.
    options: () => { const out: Payload[] = []; for (let red = 1; red <= GAME_RULES.diceSides; red++) for (let yellow = 1; yellow <= GAME_RULES.diceSides; yellow++) out.push({ red, yellow }); return out; },
    apply(s, _p, payload) { ck(s).turn.alchemy = [payload.yellow as number, payload.red as number]; }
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
    options: (_s, p) => p.cities.length < GAME_RULES.maxCities && hasCards(p.hand, CK_RULES.medicineCost) ? p.settlements.map(vertex => ({ vertex })) : [],
    apply(s, p, payload) {
      const v = payload.vertex as string; if (!p.settlements.includes(v) || p.cities.length >= GAME_RULES.maxCities) fail('Cannot upgrade here');
      pay(s, p, CK_RULES.medicineCost); p.settlements.splice(p.settlements.indexOf(v), 1); p.cities.push(v);
    }
  },
  roadBuilding: { options: (_s, p) => p.roads.length < GAME_RULES.maxRoads ? [{}] : [], apply(s, p) { grantFreeRoads(s, p, CK_RULES.freeRoads); } },
  smithing: { options: (s, p) => knightsOf(s, p.id).length ? [{}] : [], apply(s) { ck(s).turn.freePromotes += CK_RULES.freePromotes; } },
  commercialHarbor: {
    options: (s, p) => {
      const targets = others(s, p).filter(x => holdsCommodity(s, x));
      return targets.length ? resources(s).filter(r => amount(p.hand, r) >= targets.length).map(give => ({ give })) : [];
    },
    apply(s, p, payload) {
      const card = payload.give as string; const targets = others(s, p).filter(x => holdsCommodity(s, x));
      if (!resources(s).includes(card) || amount(p.hand, card) < targets.length || !targets.length) fail('Cannot make these offers');
      for (const t of targets) { moveCards(p.hand, t.hand, card, 1); addPending(s, 'ckHarbor', t.id, { data: { from: p.id, card } }); }
    }
  },
  guildDues: {
    options: (s, p) => others(s, p).filter(x => x.victoryPoints > p.victoryPoints && total(x) > 0).map(x => ({ player: x.id })),
    apply(s, p, payload) {
      const v = chosenPlayer(s, p, payload); if (!v || v.victoryPoints <= p.victoryPoints || !total(v)) fail('Choose a player with more points');
      addPending(s, 'ckTake', p.id, { count: Math.min(CK_RULES.guildDues, total(v)), data: { victim: v.id, kind: 'cards' } });
    }
  },
  merchant: {
    options: (s, p) => buildingHexes(s, p).filter(h => isLand(h.terrain)).map(h => ({ hex: h.id })),
    apply(s, p, payload) { const h = s.board.hexes[payload.hex as string]; if (!h || !hasBuildingAt(p, h) || !isLand(h.terrain)) fail('Choose a land hex next to your building'); ck(s).merchant = { hex: h.id, owner: p.id }; }
  },
  merchantFleet: { options: s => anyCard(s).map(resource => ({ resource })), apply(s, _p, payload) { const r = payload.resource as string; if (!anyCard(s).includes(r)) fail('Choose a card type'); ck(s).turn.fleet = r; } },
  resourceMonopoly: {
    options: s => resources(s).map(resource => ({ resource })),
    apply(s, p, payload) { const r = payload.resource as string; if (!resources(s).includes(r)) fail('Choose a resource'); for (const x of others(s, p)) moveCards(x.hand, p.hand, r, CK_RULES.monopolyResource); }
  },
  tradeMonopoly: {
    options: s => commodities(s).map(resource => ({ resource })),
    apply(s, p, payload) { const r = payload.resource as string; if (!commodities(s).includes(r)) fail('Choose a commodity'); for (const x of others(s, p)) moveCards(x.hand, p.hand, r, CK_RULES.monopolyCommodity); }
  },
  diplomacy: {
    options: s => openRoads(s).map(r => ({ edge: r.edge })),
    apply(s, p, payload) {
      const hit = openRoads(s).find(r => r.edge === payload.edge); if (!hit) fail('Choose an open road');
      hit!.owner.roads.splice(hit!.owner.roads.indexOf(hit!.edge), 1);
      if (hit!.owner.id === p.id) grantFreeRoads(s, p, 1);
    }
  },
  espionage: {
    options: (s, p) => others(s, p).filter(x => (ck(s).progress[x.id] ?? []).length > 0).map(x => ({ player: x.id })),
    apply(s, p, payload) { const v = chosenPlayer(s, p, payload); if (!v || !(ck(s).progress[v.id] ?? []).length) fail('Choose a player with progress cards'); addPending(s, 'ckTake', p.id, { count: 1, data: { victim: v.id, kind: 'progress' } }); }
  },
  encouragement: {
    options: (s, p) => knightsOf(s, p.id).length ? [{}] : [],
    apply(s, p) { for (const [v, k] of knightsOf(s, p.id)) if (!k.active) { k.active = true; ck(s).turn.activated.push(v); } }
  },
  intrigue: {
    options: (s, p) => Object.keys(ck(s).knights).filter(v => ck(s).knights[v]!.owner !== p.id && besideRoad(s, p, v)).map(vertex => ({ vertex })),
    apply(s, p, payload) {
      const v = payload.vertex as string; const k = ck(s).knights[v];
      if (!k || k.owner === p.id || !besideRoad(s, p, v)) fail('Choose an enemy knight next to your route');
      startRelocation(s, v);
    }
  },
  taxation: {
    options: s => ck(s).attacked ? landHexes(s).filter(h => h.id !== s.board.robber).map(h => ({ hex: h.id })) : [],
    apply(s, p, payload, random) {
      const h = s.board.hexes[payload.hex as string];
      if (!ck(s).attacked || !h || h.id === s.board.robber || !isLand(h.terrain)) fail('Cannot move the robber there');
      s.board.robber = h.id;
      for (const x of others(s, p)) if (hasBuildingAt(x, h)) steal(x, p, random);
    }
  },
  treason: {
    options: (s, p) => others(s, p).filter(x => knightsOf(s, x.id).length).map(x => ({ player: x.id })),
    apply(s, p, payload) { const v = chosenPlayer(s, p, payload); if (!v || !knightsOf(s, v.id).length) fail('Choose a player with a knight'); addPending(s, 'ckTreason', v.id, { data: { thief: p.id } }); }
  },
  wedding: {
    options: () => [{}],
    apply(s, p) { for (const x of others(s, p)) if (x.victoryPoints > p.victoryPoints && total(x) > 0) addPending(s, 'ckCards', x.id, { count: Math.min(CK_RULES.wedding, total(x)), data: { mode: 'give', to: p.id } }); }
  },
  sabotage: {
    options: () => [{}],
    apply(s, p) { for (const x of others(s, p)) if (x.victoryPoints >= p.victoryPoints && total(x) >= 2) addPending(s, 'ckCards', x.id, { count: Math.floor(total(x) / 2), data: { mode: 'discard' } }); }
  }
};
