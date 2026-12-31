import { amount, hasCards, sumHand, type Hand } from '../cards.js';
import { gain, moveCards, pay } from '../hands.js';
import type { GameState, PendingDecision, Player } from '../model.js';
import type { Payload } from '../payload.js';
import { addPending, owedDecision, settlePending } from '../pending.js';
import type { Random } from '../random.js';
import { active, fail, log, player } from '../util.js';
import { drawProgress, enforceHandLimit } from './events.js';
import { CARDS } from './progress.js';
import {
  CK_RULES, TRACKS, canAct, ck, commodities, hand, improvementCost, freeCities, knightCount, level, metropolisClaim, progressLabel, reach, recruitSpots, relocate, resources,
  startRelocation, syncKnights, totalVictoryPoints, trackOf, wallsOf, type CkState, type Knight, type Track
} from './state.js';

/** One command being applied by player `p`; `data` holds its checked payload. */
interface Command { s: GameState; p: Player; state: CkState; data: Payload; random?: Random }

const onTurn = ({ s, p }: Command) => active(s).id === p.id;
const turnAction = (c: Command): void => { if (!onTurn(c) || c.s.phase !== 'action') fail('Not your action phase'); };
const text = (c: Command, key: string) => c.data[key] as string;
const owed = (c: Command, kind: string): PendingDecision => owedDecision(c.s, kind, c.p.id);
const ownKnight = ({ state, p }: Command, vertex: string, message: string): Knight => {
  const k = state.knights[vertex];
  return k && k.owner === p.id ? k : fail(message);
};
/** The cards named in the payload, which must be `count` cards that `from` holds. */
function chosenCards(c: Command, from: Hand, count: number | undefined, message: string): Hand {
  const cards = (c.data.cards ?? {}) as Hand;
  return sumHand(cards) === count && hasCards(from, cards) ? cards : fail(message);
}
function playedCard(c: Command, card: string): void {
  const cards = hand(c.s, c.p);
  cards.splice(cards.indexOf(card), 1); c.state.decks[trackOf(card)].push(card);
}

// ---- the action phase -----------------------------------------------------------------------------

function improve(c: Command): void {
  const { s, p, state, data } = c;
  turnAction(c); const track = text(c, 'track') as Track; if (!TRACKS.includes(track) || !p.cities.length) fail('Cannot improve');
  const next = level(s, p, track) + 1; if (next > CK_RULES.maxLevel) fail('Track is complete');
  const claim = metropolisClaim(s, p, track, next); const city = data.city as string | undefined;
  if ((claim === 'new' || claim === 'steal') && (!city || !freeCities(s, p).includes(city))) fail('Choose a city for the metropolis');
  const cost = improvementCost(s, next); state.turn.crane = false;
  pay(s, p, cost ? { [CK_RULES.trackCommodity[track]]: cost } : {}); state.tracks[p.id]![track] = next;
  if (claim === 'new' || claim === 'steal') state.metro[track] = { owner: p.id, city: city!, permanent: next === CK_RULES.maxLevel };
  if (claim === 'own') state.metro[track]!.permanent = true;
  log(s, `${p.name} improved ${track} to level ${next}.`);
}
function buildWall(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const city = text(c, 'city'); if (!p.cities.includes(city) || state.walls.includes(city) || wallsOf(s, p) >= CK_RULES.wallsMax) fail('Cannot build a wall');
  pay(s, p, CK_RULES.wallCost); state.walls.push(city); log(s, `${p.name} built a city wall.`);
}
function recruitKnight(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const v = text(c, 'vertex'); if (!recruitSpots(s, p).includes(v) || knightCount(s, p.id, 1) >= CK_RULES.knightsPerLevel) fail('Cannot recruit here');
  pay(s, p, CK_RULES.knightCost); state.knights[v] = { owner: p.id, level: 1, active: false }; syncKnights(s); log(s, `${p.name} recruited a knight.`);
}
function activateKnight(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const v = text(c, 'vertex'); const k = ownKnight(c, v, 'Cannot activate'); if (k.active) fail('Cannot activate');
  pay(s, p, CK_RULES.activateCost); k.active = true; state.turn.activated.push(v); log(s, `${p.name} activated a knight.`);
}
function promoteKnight(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const v = text(c, 'vertex'); const k = ownKnight(c, v, 'Cannot promote');
  if (k.level >= 3 || state.turn.promoted.includes(v)) fail('Cannot promote');
  const to = k.level + 1;
  if ((to === 3 && level(s, p, 'politics') < CK_RULES.abilityLevel) || knightCount(s, p.id, to) >= CK_RULES.knightsPerLevel) fail('Cannot promote');
  if (state.turn.freePromotes > 0) state.turn.freePromotes--; else pay(s, p, CK_RULES.promoteCost);
  k.level = to as 2 | 3; state.turn.promoted.push(v); log(s, `${p.name} promoted a knight.`);
}
function knightReadyToAct(c: Command, from: string): Knight {
  const k = ownKnight(c, from, 'This knight cannot act');
  return canAct(c.s, from) ? k : fail('This knight cannot act');
}
function moveKnight(c: Command): void {
  const { s, p } = c;
  turnAction(c); const from = text(c, 'from'), to = text(c, 'to'); const k = knightReadyToAct(c, from);
  if (!reach(s, p, from).empty.includes(to)) fail('Cannot move there');
  relocate(s, from, to); k.active = false; log(s, `${p.name} moved a knight.`);
}
function displaceKnight(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const from = text(c, 'from'), to = text(c, 'to'); const k = knightReadyToAct(c, from);
  const victim = state.knights[to];
  if (!victim || !reach(s, p, from).enemies.includes(to) || victim.level >= k.level) return fail('Cannot displace that knight');
  delete state.knights[to]; relocate(s, from, to); k.active = false; log(s, `${p.name} displaced a knight.`);
  startRelocation(s, to, victim);
}
function chaseRobber(c: Command): void {
  const { s, p, state } = c;
  turnAction(c); const from = text(c, 'from'); const k = ownKnight(c, from, 'Cannot chase the robber');
  if (!canAct(s, from) || !state.attacked || !s.board.hexes[s.board.robber]?.vertices.includes(from)) fail('Cannot chase the robber');
  k.active = false; s.afterRobberPhase = 'action'; s.phase = 'robber'; log(s, `${p.name} chased the robber away.`);
}

const sameKey = (a: Payload) => JSON.stringify(Object.entries(a).sort(([x], [y]) => x < y ? -1 : 1));
/** Invention names two hexes; their order does not matter. */
const swapped = (a: Payload): Payload => 'hex2' in a ? { ...a, hex: a.hex2, hex2: a.hex } : a;
const has = (list: Payload[], payload: Payload) => list.some(o => sameKey(o) === sameKey(payload) || sameKey(o) === sameKey(swapped(payload)));
function playProgress(c: Command): void {
  const { s, p, data, random } = c;
  const card = text(c, 'card'); const def = CARDS[card];
  if (!def || !hand(s, p).includes(card) || !onTurn(c) || s.phase !== (def.roll ? 'roll' : 'action')) return fail('Cannot play this card');
  const { card: _card, ...params } = data;
  if (!has(def.options(s, p), params)) fail('Illegal play of this card');
  playedCard(c, card);
  def.apply(s, p, params, random); log(s, `${p.name} played ${progressLabel(card)}.`);
  for (const x of s.players) if (x !== p) x.victoryPoints = totalVictoryPoints(s, x); // sums for Wedding and Sabotage stay current
  enforceHandLimit(s);
}

// ---- decisions owed after an event ----------------------------------------------------------------

function relocateKnight(c: Command): void {
  const { s, p, state, data } = c;
  const d = owed(c, 'ckRelocate'); const { from, level: knightLevel, active: isActive } = d.data as { from: string; level: 1 | 2 | 3; active: boolean };
  const spots = reach(s, p, from).empty;
  if (data.remove === true) { if (spots.length) fail('Your knight still has a corner to move to'); log(s, `${p.name}'s knight was removed.`); }
  else {
    const to = text(c, 'to'); if (!spots.includes(to)) fail('Cannot move there');
    state.knights[to] = { owner: p.id, level: knightLevel, active: isActive }; syncKnights(s);
  }
  settlePending(s, d);
}
function drawDeck(c: Command): void {
  const { s, p } = c;
  const d = owed(c, 'ckDraw'); const track = text(c, 'deck') as Track; if (!TRACKS.includes(track)) fail('Choose a deck');
  drawProgress(s, p, track); settlePending(s, d); enforceHandLimit(s);
}
function giveCards(c: Command): void {
  const { s, p } = c;
  const d = owed(c, 'ckCards'); const { mode, to } = d.data as { mode: string; to?: string };
  const cards = chosenCards(c, p.hand, d.count, 'Choose the right cards');
  const receiver = mode === 'give' ? player(s, to!).hand : s.bank;
  for (const [id, n] of Object.entries(cards)) moveCards(p.hand, receiver, id, n);
  settlePending(s, d);
}
function removeKnight(c: Command): void {
  const { s, state } = c;
  const d = owed(c, 'ckTreason'); const v = text(c, 'vertex'); const k = ownKnight(c, v, 'Choose one of your knights');
  delete state.knights[v]; syncKnights(s); settlePending(s, d);
  const thief = player(s, (d.data as { thief: string }).thief);
  if (recruitSpots(s, thief).length && [1, 2, 3].some(l => l <= k.level && knightCount(s, thief.id, l) < CK_RULES.knightsPerLevel))
    addPending(s, 'ckPlace', thief.id, { data: { level: k.level, active: k.active } });
}
function placeKnight(c: Command): void {
  const { s, p, state, data } = c;
  const d = owed(c, 'ckPlace'); const meta = d.data as { level: number; active: boolean };
  if (data.skip !== true) {
    const v = text(c, 'vertex'); const chosen = data.level as 1 | 2 | 3;
    if (!recruitSpots(s, p).includes(v) || chosen > meta.level || knightCount(s, p.id, chosen) >= CK_RULES.knightsPerLevel) fail('Cannot place a knight there');
    state.knights[v] = { owner: p.id, level: chosen, active: meta.active }; syncKnights(s);
  }
  settlePending(s, d);
}
function harborReply(c: Command): void {
  const { s, p, data } = c;
  const d = owed(c, 'ckHarbor'); const meta = d.data as { from: string; card: string }; const from = player(s, meta.from);
  let given = meta.card;
  if (data.decline === true) { if (commodities(s).some(id => amount(p.hand, id) > 0)) fail('You must give a commodity'); }
  else { given = text(c, 'card'); if (!commodities(s).includes(given) || amount(p.hand, given) < 1) fail('Choose a commodity you hold'); }
  moveCards(p.hand, from.hand, given, 1); settlePending(s, d);
}
const victimOf = (s: GameState, d: PendingDecision): Player => player(s, (d.data as { victim: string }).victim);
function takeCards(c: Command): void {
  const { s, p } = c;
  const d = owed(c, 'ckTake'); const victim = victimOf(s, d);
  const cards = chosenCards(c, victim.hand, d.count, 'Choose cards from their hand');
  for (const [id, n] of Object.entries(cards)) moveCards(victim.hand, p.hand, id, n);
  settlePending(s, d);
}
function stealProgress(c: Command): void {
  const { s, p } = c;
  const d = owed(c, 'ckTake'); const theirs = hand(s, victimOf(s, d)); const card = text(c, 'card');
  if (!theirs.includes(card)) fail('They do not hold that card');
  theirs.splice(theirs.indexOf(card), 1); hand(s, p).push(card); settlePending(s, d); enforceHandLimit(s);
}
function discardProgress(c: Command): void {
  const { s, p } = c;
  const card = text(c, 'card'); const cards = hand(s, p); if (!cards.includes(card)) fail('You do not hold that card');
  const d = s.pending.find(x => x.kind === 'ckProgDiscard' && x.player === p.id);
  if (!d && !(onTurn(c) && cards.length > CK_RULES.progressHandLimit)) fail('No need to discard');
  playedCard(c, card);
  if (d) { d.count = (d.count ?? 1) - 1; if (!d.count) settlePending(s, d); }
}
function freeResource(c: Command): void {
  const { s, p } = c;
  const d = owed(c, 'ckFree'); const r = text(c, 'resource'); if (!resources(s).includes(r) || amount(s.bank, r) < 1) fail('Choose an available resource');
  gain(s, p, r, 1); settlePending(s, d);
}

/** Commands that settle a pending decision; nothing else is allowed while one is open. */
const RESOLVERS: Record<string, (c: Command) => void> = {
  relocate: relocateKnight, drawDeck, giveCards, removeKnight, placeKnight, harborReply, takeCards, stealProgress, discardProgress, freeResource
};
const COMMANDS: Record<string, (c: Command) => void> = {
  improve, buildWall, recruitKnight, activateKnight, promoteKnight, moveKnight, displaceKnight, chaseRobber, playProgress, ...RESOLVERS
};
export const settlesDecision = (command: string): boolean => Object.hasOwn(RESOLVERS, command);
export function applyCommand(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
  const p = player(s, actorId);
  if (!Object.hasOwn(COMMANDS, command)) fail('Unknown command');
  COMMANDS[command]!({ s, p, state: ck(s), data: (payload ?? {}) as Payload, random });
}
