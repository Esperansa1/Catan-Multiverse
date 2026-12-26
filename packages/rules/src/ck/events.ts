import type { GameState, Player } from '../model.js';
import { addPending } from '../pending.js';
import { active, fromActive, log } from '../util.js';
import { CK_RULES, ck, defence, hand, isVpCard, metropolisCities, type Track } from './state.js';

/** Turns a city into a settlement: one without a wall first, never a metropolis. Returns false when the player has none to lose. */
function pillage(s: GameState, p: Player): boolean {
  const state = ck(s); const protectedCities = metropolisCities(s);
  const options = p.cities.filter(c => !protectedCities.has(c)); if (!options.length) return false;
  const city = options.find(c => !state.walls.includes(c)) ?? options[0]!;
  p.cities.splice(p.cities.indexOf(city), 1); p.settlements.push(city); state.walls = state.walls.filter(w => w !== city);
  log(s, `${p.name}'s city was pillaged.`); return true;
}
export function drawProgress(s: GameState, p: Player, track: Track): void {
  const state = ck(s); const card = state.decks[track].shift(); if (!card) return;
  if (isVpCard(card)) { state.vp[p.id] = (state.vp[p.id] ?? 0) + 1; state.decks[track].push(card); log(s, `${p.name} played a victory point card.`); return; }
  hand(s, p).push(card); log(s, `${p.name} drew a progress card.`);
}
/** Players over the progress card limit owe a discard; the active player settles theirs before ending the turn. */
export function enforceHandLimit(s: GameState): void {
  for (const p of s.players) {
    const excess = hand(s, p).length - CK_RULES.progressHandLimit;
    if (excess > 0 && p.id !== active(s).id && !s.pending.some(d => d.kind === 'ckProgDiscard' && d.player === p.id)) addPending(s, 'ckProgDiscard', p.id, { count: excess });
  }
}
/** The barbarian ship lands: all cities against all active knights. */
export function barbarianAttack(s: GameState): void {
  const state = ck(s); const cityCount = s.players.reduce((n, p) => n + p.cities.length, 0);
  const strengths = s.players.map(p => ({ p, d: defence(s, p.id) }));
  const total = strengths.reduce((n, x) => n + x.d, 0);
  state.lastAttack = { number: (state.lastAttack?.number ?? 0) + 1, barbarians: cityCount, knights: total };
  if (!state.attacked) { state.attacked = true; s.board.robber = state.desert; log(s, 'The robber is now in play.'); }
  if (cityCount > total) {
    log(s, `The barbarians won (${cityCount} against ${total}).`);
    const groups = [...new Set(strengths.map(x => x.d))].sort((a, b) => a - b);
    // The weakest defenders lose a city; when none of them has one to lose, the next weakest do.
    for (const d of groups) { let hit = false; for (const x of strengths.filter(x => x.d === d)) hit = pillage(s, x.p) || hit; if (hit) break; }
  } else {
    log(s, `The knights drove off the barbarians (${total} against ${cityCount}).`);
    const top = Math.max(...strengths.map(x => x.d)); const best = strengths.filter(x => x.d === top).map(x => x.p);
    if (top > 0 && best.length === 1) { const hero = best[0]!; state.defender[hero.id] = (state.defender[hero.id] ?? 0) + 1; log(s, `${hero.name} defended Catan.`); }
    else if (top > 0) for (const p of fromActive(s)) if (best.includes(p)) addPending(s, 'ckDraw', p.id);
  }
  for (const k of Object.values(state.knights)) k.active = false;
  state.ship = 0;
}
