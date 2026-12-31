import { expect, type Locator, type Page } from '@playwright/test';
import { MAPS, ck, createGame, legalActions, applyAction, legalShipEdges, pick, seaState, seededRandom, sumHand,
  type EpState, type GameState } from '@hex/rules';
import { headingOf, type Heading } from '../../apps/client/src/art';

/** `npm run test:pictures` saves a picture of every scene, so new art can be judged on a real table. Normal runs skip that work. */
export const PICTURES = process.env.npm_lifecycle_event === 'test:pictures';
export const PIXELS = PICTURES ? 1.5 : 1;
/** Save a picture, `after` some milliseconds when it should catch an animation on its way. An open or syncing file can be locked for a moment, so saving retries. */
export async function picture(target: Page | Locator, name: string, after = 0): Promise<void> {
  if (!PICTURES) return;
  await new Promise(done => setTimeout(done, after));
  await expect(async () => { await target.screenshot({ path: `asset-screenshots/${name}.png` }); }).toPass({ timeout: 15_000 });
}

/** Spots with a menu that a click on their middle does not reach, because a piece, a tile or a neighbouring spot covers them. */
export const coveredSpots = (anchors: Locator): Promise<string[]> => anchors.evaluateAll(nodes => nodes.flatMap(node => {
  const box = node.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  return hit?.closest('[data-anchor]') === node ? [] : [`${node.getAttribute('data-anchor')} (${node.getAttribute('data-commands')}) under ${hit?.outerHTML.slice(0, 120)}`];
}));

/** Hand-made game states that together put every image of `assets/exp` on screen. */
export interface Scene { name: string; build: (ids: string[]) => GameState }

const SEED = 7;
const NAMES = ['Ada', 'Bea', 'Cam', 'Dov', 'Eli', 'Fay'];

/** A game just past setup, on the first player's action phase, with a few cards of each kind in every hand. */
function start(ids: string[], expansion: GameState['expansions'][number], scenario: string): GameState {
  const random = seededRandom(SEED);
  // Cities & Knights has no map of its own: it plays on the base maps.
  const map = MAPS.find(m => m.scenario === scenario) ?? MAPS.find(m => !m.expansions.length && m.supportedPlayers.includes(ids.length))!;
  let s = createGame(ids.map((id, i) => ({ id, name: NAMES[i]! })), map.id, SEED, [expansion], scenario);
  while (s.phase === 'setupSettlement' || s.phase === 'setupRoad') {
    const actor = s.players[s.turn]!.id;
    s = applyAction(s, actor, pick(legalActions(s, actor), random), random);
  }
  s.phase = 'action'; s.turn = 0; s.pending = []; s.dice = [3, 4]; s.targetScore = 99;
  for (const p of s.players) if (sumHand(p.hand) < 5) for (const id of Object.keys(p.hand)) p.hand[id] = 2;
  return s;
}

const tb = <T,>(s: GameState) => s.moduleState.tradersBarbarians as T;
const buildings = (s: GameState) => new Set(s.players.flatMap(p => [...p.settlements, ...p.cities]));
/** Hexes of a terrain, in board order. */
const hexesOf = (s: GameState, terrain: string) => Object.values(s.board.hexes).filter(h => h.terrain === terrain).map(h => h.id);
/** `count` items spread evenly over a list, so pieces do not pile up in one corner. */
const spread = <T,>(list: T[], count: number): T[] => Array.from({ length: Math.min(count, list.length) }, (_, i) => list[Math.floor(i * list.length / Math.min(count, list.length))]!);

function citiesKnights(ids: string[], eventDie: number): GameState {
  const s = start(ids, 'citiesKnights', 'citiesKnights'); const state = ck(s);
  s.dice = [3, 4, eventDie]; state.ship = 3;
  for (const p of s.players) for (const id of Object.keys(p.hand)) p.hand[id] = 2;
  // Knights stand at the open ends of their owner's roads, as in a real game. The second player's rest, so the top level shows with and without a shirt.
  const taken = buildings(s);
  s.players.forEach((p, seat) => p.roads.forEach((road, i) => {
    const end = [s.board.edges[road]!.a, s.board.edges[road]!.b].find(v => !taken.has(v) && !state.knights[v]);
    if (end) state.knights[end] = { owner: p.id, level: ((seat + i) % 3 + 1) as 1 | 2 | 3, active: seat !== 1 };
  }));
  for (const p of s.players) p.pieces.knights = Object.entries(state.knights).filter(([, k]) => k.owner === p.id).map(([v]) => v);
  const cities = s.players.map(p => p.cities[0]!);
  state.metro = { trade: { owner: ids[0]!, city: cities[0]!, permanent: false }, politics: { owner: ids[1]!, city: cities[1]!, permanent: false }, science: { owner: ids[2]!, city: cities[2]!, permanent: false } };
  state.walls = cities.slice(2);
  state.merchant = { hex: hexesOf(s, 'wool')[0]!, owner: ids[0]! };
  // Metropolis owners stand at level 4 or higher; some players share a platform.
  const levels = [[4, 2, 1], [2, 4, 1], [2, 1, 5], [3, 0, 2], [1, 2, 3], [2, 3, 0]];
  ids.forEach((id, i) => { const [trade, politics, science] = levels[i]!; state.tracks[id] = { trade: trade!, politics: politics!, science: science! }; });
  state.metro.science!.permanent = true; state.defender = { [ids[1]!]: 1, [ids[2]!]: 2 };
  state.progress[ids[0]!] = ['merchant', 'diplomacy', 'crane'];
  return s;
}

/** Ships are drawn differently along each, so the ship scenes show all three. */
const HEADINGS: Heading[] = ['falling', 'rising', 'vertical'];

function seafarers(ids: string[]): GameState {
  const s = start(ids, 'seafarers', 'fogIslands'); const sea = seaState(s);
  for (const heading of HEADINGS) for (const p of s.players) {
    const legal = legalShipEdges(s, p); const edge = legal.findLast(e => headingOf(s.board, e) === heading) ?? legal.at(-1); if (edge) p.pieces.ships = [...(p.pieces.ships ?? []), edge];
  }
  // One explored gold field; the other fog hexes stay face down.
  const gold = s.board.hexes[hexesOf(s, 'fog')[0]!]!; gold.terrain = 'gold'; gold.number = 9;
  const used = new Set(s.players.flatMap(p => [...p.roads, ...(p.pieces.ships ?? [])]));
  const coast = Object.values(s.board.edges).filter(e => !used.has(e.id) && e.hexes.some(h => s.board.hexes[h]!.terrain === 'sea')
    && e.hexes.some(h => !['sea', 'fog'].includes(s.board.hexes[h]!.terrain))).map(e => e.id);
  sea.tokens = spread(coast, 4).map(edge => ({ edge, kind: 'vp' as const }));
  sea.pirate = hexesOf(s, 'sea').at(-1)!;
  return s;
}

function fishermen(ids: string[]): GameState {
  const s = start(ids, 'tradersBarbarians', 'fishermen');
  const fish = tb<{ boot?: string; fish: Record<string, number[]> }>(s);
  fish.fish[ids[0]!] = [1, 2, 3]; fish.boot = ids[0]!;
  return s;
}

function rivers(ids: string[]): GameState {
  const s = start(ids, 'tradersBarbarians', 'rivers');
  const state = tb<{ rivers: { sites: string[] }[]; bridges: Record<string, string>; gold: Record<string, number> }>(s);
  // Every other site keeps its marker so the river itself stays visible.
  state.rivers.flatMap(r => r.sites).filter((_, i) => i % 2 === 0).forEach((edge, i) => { state.bridges[edge] = ids[i % ids.length]!; });
  state.gold[ids[0]!] = 6;
  return s;
}

function caravans(ids: string[]): GameState {
  const s = start(ids, 'tradersBarbarians', 'caravans');
  const state = tb<{ starts: { edge: string; from: string; to: string }[]; wagons: object[]; heads: string[]; supply: number }>(s);
  state.wagons = state.starts.map(w => ({ ...w })); state.heads = state.starts.map(w => w.to); state.supply -= state.starts.length;
  return s;
}

function barbarianAttack(ids: string[]): GameState {
  const s = start(ids, 'tradersBarbarians', 'barbarianAttack');
  const state = tb<{ castle: string; coast: string[]; barb: Record<string, number>; knights: Record<string, string> }>(s);
  spread(state.coast, 4).forEach((hex, i) => { state.barb[hex] = i % 3 + 1; });
  const roads = new Set(s.players.flatMap(p => p.roads));
  const inland = Object.values(s.board.edges).filter(e => e.hexes.length === 2 && !roads.has(e.id) && !e.hexes.includes(state.castle)).map(e => e.id);
  spread(inland, ids.length).forEach((edge, i) => { state.knights[edge] = ids[i % ids.length]!; });
  return s;
}

function traders(ids: string[]): GameState {
  const s = start(ids, 'tradersBarbarians', 'tradersBarbarians');
  const state = tb<{ wagons: Record<string, { at: string; level: number; load?: string; delivered: number }> }>(s);
  const loads = ['marble', 'glass', 'sand', 'tools']; const taken = buildings(s);
  const stops = spread(Object.values(s.board.vertices).filter(v => v.hexes.length === 3 && !taken.has(v.id)).map(v => v.id), ids.length);
  ids.forEach((id, i) => { state.wagons[id] = { at: stops[i]!, level: i % 5, load: loads[i % loads.length], delivered: i }; });
  return s;
}

function explorers(ids: string[]): GameState {
  const s = start(ids, 'explorersPirates', 'explorersPirates'); const state = s.moduleState.explorersPirates as EpState;
  // Turn over most of the unexplored hexes, as ships would.
  Object.entries(state.hidden).filter((_, i) => i % 4 !== 3).forEach(([id, tile]) => {
    delete state.hidden[id]; const hex = s.board.hexes[id]!; hex.terrain = tile.terrain; hex.number = tile.number;
    if (tile.shoal !== undefined) { state.shoals[id] = tile.shoal; state.hauls.push(id); }
    else if (tile.farm) state.farms[id] = { ...tile.farm, crews: [ids[0]!], sacks: [...ids] };
    else if (tile.lair !== undefined) { state.lairs[id] = { crews: { [ids[0]!]: 1 }, captured: false, resolved: false }; state.lairNumbers[id] = tile.lair; }
  });
  const cargo: EpState['ships'][number]['cargo'][] = [['settler'], ['crew', 'crew'], ['fish'], ['spice', 'spice']];
  const water = Object.values(s.board.edges).filter(e => e.hexes.every(h => s.board.hexes[h]!.terrain === 'sea') && e.hexes.length === 2).map(e => e.id);
  const spots = HEADINGS.flatMap(heading => spread(water.filter(e => headingOf(s.board, e) === heading), 3));
  // Each direction shows a full ship, an empty one, and two sharing an edge.
  state.ships = [...spots, ...spots.filter((_, i) => i % 3 === 2)].map((edge, i) => ({ id: String(i + 1), owner: ids[i % ids.length]!, edge, cargo: i % 3 === 1 ? [] : cargo[i % cargo.length]!, used: 0, boosted: false, paid: false, stopped: false }));
  state.nextShip = state.ships.length + 1;
  for (const p of s.players) { const at = p.settlements[0] ?? p.cities[0]; if (at) state.harbors[at] = []; }
  const near = new Set(state.ships.flatMap(ship => s.board.edges[ship.edge]!.hexes));
  state.pirate = { owner: ids[1]!, hex: hexesOf(s, 'sea').find(h => !near.has(h) && !(h in state.shoals))! };
  return s;
}

/** Every seat colour appears in the first, six-player scene. */
export const SCENES: Scene[] = [
  { name: 'cities-knights-ship', build: ids => citiesKnights(ids, 1) },
  { name: 'cities-knights-trade', build: ids => citiesKnights(ids.slice(0, 4), 4) },
  { name: 'cities-knights-politics', build: ids => citiesKnights(ids.slice(0, 4), 5) },
  { name: 'cities-knights-science', build: ids => citiesKnights(ids.slice(0, 4), 6) },
  { name: 'seafarers-fog-islands', build: ids => seafarers(ids.slice(0, 4)) },
  { name: 'fishermen', build: ids => fishermen(ids.slice(0, 4)) },
  { name: 'rivers', build: ids => rivers(ids.slice(0, 4)) },
  { name: 'caravans', build: ids => caravans(ids.slice(0, 4)) },
  { name: 'barbarian-attack', build: ids => barbarianAttack(ids.slice(0, 4)) },
  { name: 'traders-barbarians', build: ids => traders(ids.slice(0, 4)) },
  { name: 'explorers-pirates', build: ids => explorers(ids.slice(0, 4)) }
];
