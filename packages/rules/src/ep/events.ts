import { amount, handCards } from '../cards.js';
import { gain, moveCards } from '../hands.js';
import type { GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { active, editHex, fail, fromActive, log, player } from '../util.js';
import { EP_RULES, advance, cardsOf, ep, gold, type Ship } from './common.js';
import { ends, fogAt } from './sea.js';

// ---- exploring ------------------------------------------------------------------------------------

/** Turn over a hex: its terrain, number, token and the discoverer's reward. */
function explore(s: GameState, p: Player, hexId: string): void {
  const state = ep(s); const tile = state.hidden[hexId]; if (!tile) return;
  delete state.hidden[hexId];
  const hex = editHex(s, hexId); hex.terrain = tile.terrain; hex.number = tile.number;
  if (tile.shoal !== undefined) { state.shoals[hexId] = tile.shoal; log(s, `${p.name} found a fish shoal (${tile.shoal}).`); }
  else if (tile.farm) { state.farms[hexId] = { ability: tile.farm.ability, bonus: tile.farm.bonus, crews: [], sacks: s.players.map(x => x.id) }; log(s, `${p.name} found a spice farm.`); }
  else if (tile.lair !== undefined) { state.lairs[hexId] = { crews: {}, captured: false, resolved: false }; state.lairNumbers[hexId] = tile.lair; log(s, `${p.name} found a gold field guarded by pirates.`); }
  else log(s, `${p.name} discovered ${tile.terrain === 'sea' ? 'open sea' : tile.terrain}.`);
  const rewarded = tile.number !== null && gain(s, p, tile.terrain, 1) > 0;
  if (!rewarded) gain(s, p, 'gold', EP_RULES.goldPerExplore);
}
/** Explores every unexplored hex at the ship's ends. Returns false when there was none. */
export function exploreFrom(s: GameState, p: Player, ship: Ship): boolean {
  const found = [...new Set(ends(s, ship.edge).flatMap(v => fogAt(s, v)))];
  for (const h of found) explore(s, p, h);
  return found.length > 0;
}

// ---- the pirate -----------------------------------------------------------------------------------

export function seaHexesForPirate(s: GameState): string[] {
  const state = ep(s); const home = new Set(state.home);
  return Object.values(s.board.hexes).filter(h => h.terrain === 'sea' && h.id !== state.council && h.id !== state.pirate?.hex
    && !h.vertices.some(v => s.board.vertices[v]!.hexes.some(x => home.has(x)))).map(h => h.id);
}
export function victimsAt(s: GameState, actor: string, hex: string): string[] {
  const on = new Set(ep(s).ships.filter(x => x.owner !== actor && s.board.edges[x.edge]!.hexes.includes(hex)).map(x => x.owner));
  return s.players.filter(p => on.has(p.id) && (cardsOf(p) > 0 || gold(p) > 0)).map(p => p.id);
}
/** The roller or a chaser puts a pirate ship on the board; the starting island's waters and the Council hex are closed. */
export function placePirate(s: GameState, p: Player, hex: string, victimId: string | undefined, stolen: string | undefined, random?: Random): void {
  const state = ep(s);
  if (s.phase !== 'robber' || active(s).id !== p.id || !seaHexesForPirate(s).includes(hex)) fail('Illegal pirate move');
  const victims = victimsAt(s, p.id, hex);
  if (victims.length && (!victimId || !victims.includes(victimId))) fail('Choose a player with a ship there');
  if (!victims.length && victimId) fail('No player to rob');
  state.pirate = { owner: p.id, hex };
  state.hauls = state.hauls.filter(h => h !== hex);
  log(s, `${p.name} placed a pirate ship.`);
  if (victimId) {
    // Gold is taken only from a player without cards.
    const victim = player(s, victimId); const cards = handCards(victim.hand).filter(c => c !== 'gold');
    const card = cards.length ? (random ? cards[random.int(cards.length)] : stolen) : 'gold';
    if (!card || amount(victim.hand, card) < 1 || (cards.length && !cards.includes(card))) fail('Invalid stolen card');
    moveCards(victim.hand, p.hand, card, 1);
    log(s, `${p.name} stole a card from ${victim.name}.`);
  }
  s.phase = s.afterRobberPhase;
}

// ---- lairs ----------------------------------------------------------------------------------------

/** Dice rounds before a tie between the crews of a lair goes to the player next in turn order. */
const MAX_HERO_ROLLS = 20;
/** Clears every captured lair: gold and a step for each player with crew there, and one more step for the hero. */
export function resolveLairs(s: GameState, random?: Random): void {
  const state = ep(s); const me = active(s);
  for (const [hex, lair] of Object.entries(state.lairs)) {
    if (!lair.captured || lair.resolved) continue;
    const crewsOf = (p: Player) => lair.crews[p.id] ?? 0;
    const order = fromActive(s).filter(p => crewsOf(p) > 0);
    for (const p of order) { gain(s, p, 'gold', EP_RULES.lairGold); advance(s, 'lairs', p.id); }
    let tied = order;
    for (let round = 0; round < MAX_HERO_ROLLS && tied.length > 1; round++) {
      const rolls = tied.map(p => ({ p, sum: (random ? 1 + random.int(6) : 3) + crewsOf(p) }));
      const top = Math.max(...rolls.map(r => r.sum)); const best = rolls.filter(r => r.sum === top).map(r => r.p);
      const most = Math.max(...best.map(crewsOf));
      tied = best.filter(p => crewsOf(p) === most);
      if (!random) break;
    }
    const hero = tied[0]!;
    advance(s, 'lairs', hero.id); lair.crews[hero.id] = Math.max(0, crewsOf(hero) - 1); state.supply[hero.id]!.crews++;
    lair.resolved = true; editHex(s, hex).number = state.lairNumbers[hex] ?? null;
    log(s, `${me.name}'s turn ended: the lair was cleared, ${hero.name} is the hero.`);
  }
}
