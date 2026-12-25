import { amount, handCards, registerCardType, sumHand, type Hand } from '../cards.js';
import { BaseRuleModule } from '../extensions.js';
import type { Action, GameState, Player } from '../model.js';
import type { Random } from '../random.js';
import { productionDice } from '../base.js';
import { GAME_RULES } from '../constants.js';
import { active, fail, log, player } from '../util.js';
import { CARDS, wallsOf } from './progress.js';
import {
  CK, CK_RULES, PROGRESS, TRACKS, act, canAct, ck, commodities, defence, freshTurn, gain, hand, isVpCard, knightCount, knightsOf, level, metropolisCities,
  move, pay, pending, progressLabel, reach, recruitSpots, relocate, resources, startRelocation, syncKnights, totalVictoryPoints, trackOf, type CkState, type Track
} from './state.js';

for (const id of ['paper', 'cloth', 'coin']) registerCardType({ id, kind: 'commodity', bank: CK_RULES.commodityBank, module: CK });

type Payload = Record<string, unknown>;
const RESOLVERS = ['relocate', 'drawDeck', 'giveCards', 'removeKnight', 'placeKnight', 'harborReply', 'takeCards', 'stealProgress', 'discardProgress', 'freeResource'] as const;
const PENDING_KINDS = ['ckRelocate', 'ckDraw', 'ckCards', 'ckTreason', 'ckPlace', 'ckHarbor', 'ckTake', 'ckProgDiscard', 'ckFree'];
const sameKey = (a: Payload) => JSON.stringify(Object.entries(a).sort(([x], [y]) => x < y ? -1 : 1));
const swapped = (a: Payload): Payload => 'hex2' in a ? { ...a, hex: a.hex2, hex2: a.hex } : a;
const has = (list: Payload[], payload: Payload) => list.some(o => sameKey(o) === sameKey(payload) || sameKey(o) === sameKey(swapped(payload)));
const shuffled = <T>(values: T[], random: Random): T[] => {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) { const j = random.int(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
};
const ckPending = (s: GameState) => s.pending.filter(d => PENDING_KINDS.includes(d.kind));

function pillage(s: GameState, p: Player): boolean {
  const state = ck(s); const protectedCities = metropolisCities(s);
  const options = p.cities.filter(c => !protectedCities.has(c)); if (!options.length) return false;
  const city = options.find(c => !state.walls.includes(c)) ?? options[0]!;
  p.cities.splice(p.cities.indexOf(city), 1); p.settlements.push(city); state.walls = state.walls.filter(w => w !== city);
  log(s, `${p.name}'s city was pillaged.`); return true;
}
function drawCard(s: GameState, p: Player, track: Track): void {
  const state = ck(s); const card = state.decks[track].shift(); if (!card) return;
  if (isVpCard(card)) { state.vp[p.id] = (state.vp[p.id] ?? 0) + 1; state.decks[track].push(card); log(s, `${p.name} played a victory point card.`); return; }
  hand(s, p).push(card); log(s, `${p.name} drew a progress card.`);
}
function enforceHandLimit(s: GameState): void {
  for (const p of s.players) {
    const excess = hand(s, p).length - CK_RULES.progressHandLimit;
    if (excess > 0 && p.id !== active(s).id && !s.pending.some(d => d.kind === 'ckProgDiscard' && d.player === p.id)) pending(s, 'ckProgDiscard', p.id, undefined, excess);
  }
}
function barbarians(s: GameState): void {
  const state = ck(s); const cityCount = s.players.reduce((n, p) => n + p.cities.length, 0);
  const strengths = s.players.map(p => ({ p, d: defence(s, p.id) }));
  const total = strengths.reduce((n, x) => n + x.d, 0);
  state.lastAttack = { number: (state.lastAttack?.number ?? 0) + 1, barbarians: cityCount, knights: total };
  if (!state.attacked) { state.attacked = true; s.board.robber = state.desert; log(s, 'The robber is now in play.'); }
  if (cityCount > total) {
    log(s, `The barbarians won (${cityCount} against ${total}).`);
    const groups = [...new Set(strengths.map(x => x.d))].sort((a, b) => a - b);
    for (const d of groups) { let hit = false; for (const x of strengths.filter(x => x.d === d)) hit = pillage(s, x.p) || hit; if (hit) break; }
  } else {
    log(s, `The knights drove off the barbarians (${total} against ${cityCount}).`);
    const top = Math.max(...strengths.map(x => x.d)); const best = strengths.filter(x => x.d === top);
    if (top > 0 && best.length === 1) { state.defender[best[0]!.p.id] = (state.defender[best[0]!.p.id] ?? 0) + 1; log(s, `${best[0]!.p.name} defended Catan.`); }
    else if (top > 0) for (let i = 0; i < s.players.length; i++) { const p = s.players[(s.turn + i) % s.players.length]!; if (best.some(x => x.p === p)) pending(s, 'ckDraw', p.id); }
  }
  for (const k of Object.values(state.knights)) k.active = false;
  state.ship = 0;
}

type Claim = 'new' | 'steal' | 'own' | undefined;
function metropolisClaim(s: GameState, p: Player, track: Track, next: number): Claim {
  const m = ck(s).metro[track];
  if (!CK_RULES.metropolisLevels.includes(next)) return undefined;
  if (next === CK_RULES.metropolisLevels[0]) return m ? undefined : 'new';
  if (!m) return 'new';
  return m.owner === p.id ? 'own' : m.permanent ? undefined : 'steal';
}
const freeCities = (s: GameState, p: Player) => p.cities.filter(c => !metropolisCities(s).has(c));

export class CitiesKnightsModule extends BaseRuleModule {
  readonly id = CK;
  readonly scenarios = ['citiesKnights'];

  initialize(s: GameState, random: Random): void {
    const decks = Object.fromEntries(TRACKS.map(t => [t, shuffled(PROGRESS[t].flatMap(c => Array<string>(c.copies).fill(c.id)), random)])) as Record<Track, string[]>;
    const state: CkState = {
      ship: 0, attacked: false, desert: s.board.robber, tracks: {}, knights: {}, walls: [], metro: {}, defender: {}, vp: {}, decks, progress: {},
      turn: freshTurn(), upgradeNext: false
    };
    for (const p of s.players) { state.tracks[p.id] = { trade: 0, politics: 0, science: 0 }; state.progress[p.id] = []; }
    s.moduleState[CK] = state; s.deck = []; s.board.robber = ''; syncKnights(s);
  }

  rollDice(s: GameState, random: Random): number[] {
    const state = ck(s); const alchemy = state.turn.alchemy; state.turn.alchemy = undefined;
    const [red, yellow] = alchemy ?? productionDice(s, random);
    return [red!, yellow!, 1 + random.int(GAME_RULES.diceSides)];
  }
  afterRoll(s: GameState, dice: number[]): void {
    const state = ck(s); state.turn.before = Object.fromEntries(s.players.map(p => [p.id, sumHand(p.hand)]));
    const event = dice[CK_RULES.eventDie]; if (event === undefined) return;
    const track = CK_RULES.eventTracks[event];
    if (!track) { state.ship++; if (state.ship >= CK_RULES.barbarianSteps) barbarians(s); return; }
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[(s.turn + i) % s.players.length]!; const lv = level(s, p, track);
      if (lv >= 1 && dice[CK_RULES.redDie]! <= lv + CK_RULES.drawRange) drawCard(s, p, track);
    }
    enforceHandLimit(s);
  }
  afterProduction(s: GameState): void {
    const before = ck(s).turn.before;
    for (const p of s.players) if (level(s, p, 'science') >= CK_RULES.abilityLevel && before[p.id] === sumHand(p.hand) && resources(s).some(r => amount(s.bank, r) > 0)) pending(s, 'ckFree', p.id);
  }
  cityYield(_s: GameState, terrain: string): string[] | undefined { return CK_RULES.cityYield[terrain]; }
  discardThreshold(s: GameState, p: Player): number { return s.settings.discardLimit + CK_RULES.wallHandBonus * wallsOf(s, p); }
  bankRate(s: GameState, p: Player, give: string): number | undefined {
    const state = ck(s); const merchantHex = state.merchant?.owner === p.id ? s.board.hexes[state.merchant.hex] : undefined;
    const merchantCard = merchantHex ? resources(s).find(r => r === merchantHex.terrain) : undefined;
    if (state.turn.fleet === give || (merchantCard && merchantCard === give)) return CK_RULES.merchantRate;
    return commodities(s).includes(give) && level(s, p, 'trade') >= CK_RULES.abilityLevel ? CK_RULES.tradeRate : undefined;
  }
  robberActive(s: GameState): boolean { return ck(s).attacked; }
  canEndTurn(s: GameState): boolean { return hand(s, active(s)).length <= CK_RULES.progressHandLimit; }
  targetScore(): number { return CK_RULES.targetScore; }
  awards() { return { longestRoad: true, largestArmy: false }; }
  points(s: GameState, p: Player): number { return totalVictoryPoints(s, p); }

  beforeAction(s: GameState, _actorId: string, action: Action): void {
    if (action.type === 'placeSettlement' && s.phase === 'setupSettlement' && s.setupStep >= s.players.length) ck(s).upgradeNext = true;
    const owed = ckPending(s);
    if (owed.length && !(action.type === 'extension' && (RESOLVERS as readonly string[]).includes(action.command))) fail('Resolve the pending decision first');
  }
  afterAction(s: GameState, _actorId: string, action: Action): void {
    const state = ck(s);
    if (state.upgradeNext && action.type === 'placeSettlement') {
      state.upgradeNext = false; const p = active(s); const v = p.settlements.pop();
      if (v) p.cities.push(v);
    }
    if (action.type === 'endTurn') state.turn = freshTurn();
  }

  validateCommand(command: string, payload: unknown): unknown {
    const raw = (payload ?? {}) as Payload; const out: Payload = {};
    const str = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length < 200 ? v : fail('Invalid command');
    for (const key of ['track', 'city', 'vertex', 'from', 'to', 'hex', 'hex2', 'edge', 'card', 'give', 'resource', 'player', 'deck']) if (raw[key] !== undefined) out[key] = str(raw[key]);
    if (raw.level !== undefined) out.level = [1, 2, 3].includes(raw.level as number) ? raw.level : fail('Invalid command');
    if (raw.dice !== undefined) out.dice = Array.isArray(raw.dice) && raw.dice.length === 2 && raw.dice.every(n => Number.isInteger(n) && n >= 1 && n <= 6) ? [...raw.dice as number[]].sort() : fail('Invalid command');
    for (const key of ['remove', 'skip', 'decline']) if (raw[key] === true) out[key] = true;
    if (raw.cards !== undefined) {
      const cards = raw.cards as Record<string, unknown>; const hand: Hand = {};
      if (!cards || typeof cards !== 'object') fail('Invalid command');
      for (const [id, n] of Object.entries(cards)) { if (!Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > 99) fail('Invalid command'); if (n) hand[id] = n as number; }
      out.cards = hand;
    }
    void command; return out;
  }

  applyExtensionAction(s: GameState, actorId: string, command: string, payload: unknown, random?: Random): void {
    const data = (payload ?? {}) as Payload;
    const p = player(s, actorId); const state = ck(s); const onTurn = active(s).id === actorId;
    const turnAction = () => { if (!onTurn || s.phase !== 'action') fail('Not your action phase'); };
    const owed = (kind: string) => s.pending.find(d => d.kind === kind && d.player === actorId) ?? fail('Nothing to decide');
    const done = (d: { id: number }) => { s.pending = s.pending.filter(x => x.id !== d.id); };
    const str = (key: string) => data[key] as string;
    switch (command) {
      case 'improve': {
        turnAction(); const track = str('track') as Track; if (!TRACKS.includes(track) || !p.cities.length) fail('Cannot improve');
        const next = level(s, p, track) + 1; if (next > CK_RULES.maxLevel) fail('Track is complete');
        const claim = metropolisClaim(s, p, track, next); const city = data.city as string | undefined;
        if ((claim === 'new' || claim === 'steal') && (!city || !freeCities(s, p).includes(city))) fail('Choose a city for the metropolis');
        const need = Math.max(0, next - (state.turn.crane ? 1 : 0)); state.turn.crane = false;
        pay(s, p, need ? { [CK_RULES.trackCommodity[track]]: need } : {}); state.tracks[p.id]![track] = next;
        if (claim === 'new' || claim === 'steal') state.metro[track] = { owner: p.id, city: city!, permanent: next === CK_RULES.maxLevel };
        if (claim === 'own') state.metro[track]!.permanent = true;
        log(s, `${p.name} improved ${track} to level ${next}.`); break;
      }
      case 'buildWall': {
        turnAction(); const city = str('city'); if (!p.cities.includes(city) || state.walls.includes(city) || wallsOf(s, p) >= CK_RULES.wallsMax) fail('Cannot build a wall');
        pay(s, p, CK_RULES.wallCost); state.walls.push(city); log(s, `${p.name} built a city wall.`); break;
      }
      case 'recruitKnight': {
        turnAction(); const v = str('vertex'); if (!recruitSpots(s, p).includes(v) || knightCount(s, p.id, 1) >= CK_RULES.knightsPerLevel) fail('Cannot recruit here');
        pay(s, p, CK_RULES.knightCost); state.knights[v] = { owner: p.id, level: 1, active: false }; syncKnights(s); log(s, `${p.name} recruited a knight.`); break;
      }
      case 'activateKnight': {
        turnAction(); const v = str('vertex'); const k = state.knights[v]; if (!k || k.owner !== p.id || k.active) fail('Cannot activate');
        pay(s, p, CK_RULES.activateCost); k!.active = true; state.turn.activated.push(v); log(s, `${p.name} activated a knight.`); break;
      }
      case 'promoteKnight': {
        turnAction(); const v = str('vertex'); const k = state.knights[v];
        if (!k || k.owner !== p.id || k.level >= 3 || state.turn.promoted.includes(v)) fail('Cannot promote');
        const to = k!.level + 1;
        if ((to === 3 && level(s, p, 'politics') < CK_RULES.abilityLevel) || knightCount(s, p.id, to) >= CK_RULES.knightsPerLevel) fail('Cannot promote');
        if (state.turn.freePromotes > 0) state.turn.freePromotes--; else pay(s, p, CK_RULES.promoteCost);
        k!.level = to as 2 | 3; state.turn.promoted.push(v); log(s, `${p.name} promoted a knight.`); break;
      }
      case 'moveKnight': case 'displaceKnight': {
        turnAction(); const from = str('from'), to = str('to'); const k = state.knights[from];
        if (!k || k.owner !== p.id || !canAct(s, from)) fail('This knight cannot act');
        const r = reach(s, p, from);
        if (command === 'moveKnight') {
          if (!r.empty.includes(to)) fail('Cannot move there');
          relocate(s, from, to); k!.active = false; log(s, `${p.name} moved a knight.`);
        } else {
          const victim = state.knights[to];
          if (!victim || !r.enemies.includes(to) || victim.level >= k!.level) fail('Cannot displace that knight');
          delete state.knights[to]; relocate(s, from, to); k!.active = false; log(s, `${p.name} displaced a knight.`);
          startRelocation(s, to, victim);
        }
        break;
      }
      case 'chaseRobber': {
        turnAction(); const from = str('from'); const k = state.knights[from];
        if (!k || k.owner !== p.id || !canAct(s, from) || !state.attacked || !s.board.hexes[s.board.robber]?.vertices.includes(from)) fail('Cannot chase the robber');
        k!.active = false; s.afterRobberPhase = 'action'; s.phase = 'robber'; log(s, `${p.name} chased the robber away.`); break;
      }
      case 'playProgress': {
        const card = str('card'); const cards = hand(s, p); const def = CARDS[card];
        if (!def || !cards.includes(card) || !onTurn || s.phase !== (def.roll ? 'roll' : 'action')) fail('Cannot play this card');
        const { card: _card, ...params } = data; void _card;
        if (!has(def!.options(s, p), params)) fail('Illegal play of this card');
        cards.splice(cards.indexOf(card), 1); state.decks[trackOf(card)].push(card);
        def!.apply(s, p, params, random); log(s, `${p.name} played ${progressLabel(card)}.`);
        for (const x of s.players) if (x !== p) x.victoryPoints = totalVictoryPoints(s, x); // sums for Wedding and Sabotage stay current
        enforceHandLimit(s); break;
      }
      case 'relocate': {
        const d = owed('ckRelocate'); const { from, level: lv, active } = d.data as { from: string; level: 1 | 2 | 3; active: boolean };
        if (data.remove === true) log(s, `${p.name}'s knight was removed.`);
        else {
          const to = str('to'); if (!reach(s, p, from).empty.includes(to)) fail('Cannot move there');
          state.knights[to] = { owner: p.id, level: lv, active }; syncKnights(s);
        }
        done(d); break;
      }
      case 'drawDeck': {
        const d = owed('ckDraw'); const track = str('deck') as Track; if (!TRACKS.includes(track)) fail('Choose a deck');
        drawCard(s, p, track); done(d); enforceHandLimit(s); break;
      }
      case 'giveCards': {
        const d = owed('ckCards'); const cards = (data.cards ?? {}) as Hand; const meta = d.data as { mode: string; to?: string };
        if (sumHand(cards) !== d.count || Object.entries(cards).some(([id, n]) => amount(p.hand, id) < n)) fail('Choose the right cards');
        for (const [id, n] of Object.entries(cards)) {
          if (meta.mode === 'give') move(p.hand, player(s, meta.to!).hand, id, n); else { p.hand[id] = amount(p.hand, id) - n; s.bank[id] = amount(s.bank, id) + n; }
        }
        done(d); break;
      }
      case 'removeKnight': {
        const d = owed('ckTreason'); const v = str('vertex'); const k = state.knights[v]; if (!k || k.owner !== p.id) fail('Choose one of your knights');
        delete state.knights[v]; syncKnights(s); done(d);
        const thief = player(s, (d.data as { thief: string }).thief);
        if (recruitSpots(s, thief).length && [1, 2, 3].some(l => l <= k!.level && knightCount(s, thief.id, l) < CK_RULES.knightsPerLevel))
          pending(s, 'ckPlace', thief.id, { level: k!.level, active: k!.active });
        break;
      }
      case 'placeKnight': {
        const d = owed('ckPlace'); const meta = d.data as { level: number; active: boolean };
        if (data.skip !== true) {
          const v = str('vertex'); const lv = data.level as 1 | 2 | 3;
          if (!recruitSpots(s, p).includes(v) || lv > meta.level || knightCount(s, p.id, lv) >= CK_RULES.knightsPerLevel) fail('Cannot place a knight there');
          state.knights[v] = { owner: p.id, level: lv, active: meta.active }; syncKnights(s);
        }
        done(d); break;
      }
      case 'harborReply': {
        const d = owed('ckHarbor'); const meta = d.data as { from: string; card: string }; const from = player(s, meta.from);
        if (data.decline === true) { if (commodities(s).some(c => amount(p.hand, c) > 0)) fail('You must give a commodity'); move(p.hand, from.hand, meta.card, 1); }
        else { const c = str('card'); if (!commodities(s).includes(c) || amount(p.hand, c) < 1) fail('Choose a commodity you hold'); move(p.hand, from.hand, c, 1); }
        done(d); break;
      }
      case 'takeCards': {
        const d = owed('ckTake'); const victim = player(s, (d.data as { victim: string }).victim); const cards = (data.cards ?? {}) as Hand;
        if (sumHand(cards) !== d.count || Object.entries(cards).some(([id, n]) => amount(victim.hand, id) < n)) fail('Choose cards from their hand');
        for (const [id, n] of Object.entries(cards)) move(victim.hand, p.hand, id, n);
        done(d); break;
      }
      case 'stealProgress': {
        const d = owed('ckTake'); const victim = player(s, (d.data as { victim: string }).victim); const card = str('card'); const theirs = hand(s, victim);
        if (!theirs.includes(card)) fail('They do not hold that card');
        theirs.splice(theirs.indexOf(card), 1); hand(s, p).push(card); done(d); enforceHandLimit(s); break;
      }
      case 'discardProgress': {
        const card = str('card'); const cards = hand(s, p); if (!cards.includes(card)) fail('You do not hold that card');
        const d = s.pending.find(x => x.kind === 'ckProgDiscard' && x.player === actorId);
        if (!d && !(onTurn && cards.length > CK_RULES.progressHandLimit)) fail('No need to discard');
        cards.splice(cards.indexOf(card), 1); state.decks[trackOf(card)].push(card);
        if (d) { d.count = (d.count ?? 1) - 1; if (!d.count) done(d); }
        break;
      }
      case 'freeResource': {
        const d = owed('ckFree'); const r = str('resource'); if (!resources(s).includes(r) || amount(s.bank, r) < 1) fail('Choose an available resource');
        gain(s, p, r, 1); done(d); break;
      }
      default: fail('Unknown command');
    }
  }

  legalActions(s: GameState, playerId: string): Action[] {
    const p = player(s, playerId); const state = ck(s); const out: Action[] = [];
    const mine = s.pending.filter(d => d.player === playerId && PENDING_KINDS.includes(d.kind));
    for (const d of mine) {
      switch (d.kind) {
        case 'ckRelocate': { const m = d.data as { from: string }; const spots = reach(s, p, m.from).empty; for (const to of spots) out.push(act('relocate', { to })); if (!spots.length) out.push(act('relocate', { remove: true })); break; }
        case 'ckDraw': for (const deck of TRACKS) if (state.decks[deck].length) out.push(act('drawDeck', { deck })); if (!out.length) out.push(act('drawDeck', { deck: 'science' })); break;
        case 'ckCards': for (const cards of cardChoices(p.hand, d.count ?? 0)) out.push(act('giveCards', { cards })); break;
        case 'ckTreason': for (const [vertex] of knightsOf(s, playerId)) out.push(act('removeKnight', { vertex })); break;
        case 'ckPlace': {
          const m = d.data as { level: number };
          for (const vertex of recruitSpots(s, p)) for (const lv of [1, 2, 3]) if (lv <= m.level && knightCount(s, playerId, lv) < CK_RULES.knightsPerLevel) out.push(act('placeKnight', { vertex, level: lv }));
          out.push(act('placeKnight', { skip: true })); break;
        }
        case 'ckHarbor': {
          const gives = commodities(s).filter(c => amount(p.hand, c) > 0);
          for (const card of gives) out.push(act('harborReply', { card })); if (!gives.length) out.push(act('harborReply', { decline: true })); break;
        }
        case 'ckTake': {
          const m = d.data as { victim: string; kind: string }; const victim = player(s, m.victim);
          if (m.kind === 'cards') for (const cards of cardChoices(victim.hand, d.count ?? 0)) out.push(act('takeCards', { cards }));
          else for (const card of new Set(hand(s, victim))) out.push(act('stealProgress', { card }));
          break;
        }
        case 'ckProgDiscard': for (const card of new Set(hand(s, p))) out.push(act('discardProgress', { card })); break;
        case 'ckFree': for (const resource of resources(s)) if (amount(s.bank, resource) > 0) out.push(act('freeResource', { resource })); break;
      }
    }
    if (ckPending(s).length || active(s).id !== playerId) return out;
    const turn = s.phase === 'action';
    if (hand(s, p).length > CK_RULES.progressHandLimit && ['roll', 'action'].includes(s.phase)) for (const card of new Set(hand(s, p))) out.push(act('discardProgress', { card }));
    for (const card of new Set(hand(s, p))) {
      const def = CARDS[card]; if (!def || s.phase !== (def.roll ? 'roll' : 'action')) continue;
      for (const o of def.options(s, p)) out.push(act('playProgress', { card, ...o }));
    }
    if (!turn) return out;
    if (p.cities.length) for (const track of TRACKS) {
      const next = level(s, p, track) + 1; if (next > CK_RULES.maxLevel) continue;
      const need = Math.max(0, next - (state.turn.crane ? 1 : 0)); if (amount(p.hand, CK_RULES.trackCommodity[track]) < need) continue;
      const claim = metropolisClaim(s, p, track, next);
      if (claim === 'new' || claim === 'steal') for (const city of freeCities(s, p)) out.push(act('improve', { track, city }));
      else out.push(act('improve', { track }));
    }
    if (wallsOf(s, p) < CK_RULES.wallsMax && amount(p.hand, 'brick') >= CK_RULES.wallCost.brick!) for (const city of p.cities) if (!state.walls.includes(city)) out.push(act('buildWall', { city }));
    const afford = (cost: Hand) => Object.entries(cost).every(([id, n]) => amount(p.hand, id) >= n);
    if (afford(CK_RULES.knightCost) && knightCount(s, playerId, 1) < CK_RULES.knightsPerLevel) for (const vertex of recruitSpots(s, p)) out.push(act('recruitKnight', { vertex }));
    for (const [vertex, k] of knightsOf(s, playerId)) {
      if (!k.active && afford(CK_RULES.activateCost)) out.push(act('activateKnight', { vertex }));
      const to = k.level + 1;
      if (k.level < 3 && !state.turn.promoted.includes(vertex) && (state.turn.freePromotes > 0 || afford(CK_RULES.promoteCost))
        && (to < 3 || level(s, p, 'politics') >= CK_RULES.abilityLevel) && knightCount(s, playerId, to) < CK_RULES.knightsPerLevel) out.push(act('promoteKnight', { vertex }));
      if (!canAct(s, vertex)) continue;
      const r = reach(s, p, vertex);
      for (const dest of r.empty) out.push(act('moveKnight', { from: vertex, to: dest }));
      for (const dest of r.enemies) if (state.knights[dest]!.level < k.level) out.push(act('displaceKnight', { from: vertex, to: dest }));
      if (state.attacked && s.board.hexes[s.board.robber]?.vertices.includes(vertex)) out.push(act('chaseRobber', { from: vertex }));
    }
    return out;
  }

  projectState(s: GameState, viewerId: string): unknown {
    const state = ck(s); const { decks, progress, ...open } = structuredClone(state);
    const reveal = s.pending.find(d => d.kind === 'ckTake' && d.player === viewerId);
    const victim = reveal ? player(s, (reveal.data as { victim: string }).victim) : undefined;
    return {
      ...open, progressCounts: Object.fromEntries(Object.entries(progress).map(([id, cards]) => [id, cards.length])),
      deckCounts: Object.fromEntries(TRACKS.map(t => [t, decks[t].length])), progress: progress[viewerId] ?? [],
      reveal: victim ? ((reveal!.data as { kind: string }).kind === 'cards' ? { hand: { ...victim.hand } } : { progress: [...(progress[victim.id] ?? [])] }) : undefined
    };
  }
}
const MAX_CARD_CHOICES = 8;
/** Every way to pick one or two cards, or a few samples for larger counts (the full set can be huge). */
function cardChoices(from: Hand, count: number): Hand[] {
  const ids = Object.keys(from).filter(id => amount(from, id) > 0); const seen = new Map<string, Hand>();
  const add = (chosen: Hand) => { if (sumHand(chosen) === count && Object.entries(chosen).every(([id, n]) => amount(from, id) >= n)) seen.set(JSON.stringify(Object.entries(chosen).sort()), chosen); };
  if (count <= 2) { for (const a of ids) for (const b of count === 1 ? [''] : ids) add(count === 1 ? { [a]: 1 } : a === b ? { [a]: 2 } : { [a]: 1, [b]: 1 }); return [...seen.values()]; }
  const cards = handCards(from);
  for (let start = 0; start < Math.min(cards.length, MAX_CARD_CHOICES); start++) {
    const chosen: Hand = {};
    for (let i = 0; i < count; i++) { const id = cards[(start * 3 + i) % cards.length]!; chosen[id] = amount(chosen, id) + 1; }
    add(chosen);
  }
  return [...seen.values()];
}
export const citiesKnightsModule = new CitiesKnightsModule();
