import { expect } from 'vitest';
import {
  BARB_RULES, EP_RULES, GAME_RULES, GameState, MAPS, PUBLIC_STATE_FIELDS, SEAFARERS_SCENARIOS, amount, applyAction, cardIdsFor, createGame, legalActions, legalRoadEdges, legalSettlementVertices, parseAction, pick, playerView, seededRandom, startingBank, sumHand,
  type Action, type BarbState, type EpState, type Expansion, type Random
} from '../src/index.js';

export const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));

/** Plays the setup, each player on the first free spot. */
export function finishSetup(state: GameState) {
  while (state.phase.startsWith('setup')) {
    const id = state.players[state.turn]!.id;
    state = applyAction(state, id, state.phase === 'setupSettlement'
      ? { type: 'placeSettlement', vertex: legalSettlementVertices(state, id)[0]! }
      : { type: 'placeRoad', edge: legalRoadEdges(state, id)[0]! });
  }
  return state;
}

const VIEW_KEYS = new Set<string>([...PUBLIC_STATE_FIELDS, 'cardTypes', 'developmentRemaining', 'bankRates', 'roadLengths', 'moduleState', 'log', 'players', 'offers', 'legal']);
const HIDDEN_PLAYER_KEYS = ['hand', 'development', 'newDevelopment'] as const;

// These checks run after every simulated action: they collect problems in plain code and assert once,
// because one vitest `expect` per fact made the checks cost more than the game itself.

/** Build every player's view and check that nothing hidden from them is in it. */
export function expectViewsHideSecrets(state: GameState): void {
  const problems: string[] = [];
  const secrets = state.log.filter(e => e.to);
  for (const viewer of [...state.players, { id: 'spectator:test' }]) { // a spectator has no seat, so every hand is another player's
    const view = playerView(state, viewer.id) as Record<string, unknown> & { players: Record<string, unknown>[]; log: { id: number }[] };
    for (const key of Object.keys(view)) if (!VIEW_KEYS.has(key)) problems.push(`unexpected view field ${key}`);
    if (view.deck !== undefined) problems.push(`${viewer.id} sees the deck`);
    for (const other of view.players) if (other.id !== viewer.id) for (const key of HIDDEN_PLAYER_KEYS)
      if (other[key] !== undefined) problems.push(`${viewer.id} sees ${String(other.id)}.${key}`);
    const visible = new Set(view.log.map(e => e.id));
    for (const entry of secrets) if (!entry.to!.includes(viewer.id) && visible.has(entry.id)) problems.push(`${viewer.id} sees private log ${entry.id}`);
  }
  expect(problems).toEqual([]);
}

/** Bank plus every hand must equal what the game started with, card type by card type. */
export function expectCardsConserved(state: GameState): void {
  const problems: string[] = [];
  const start = startingBank(state.expansions, state.players.length >= 5);
  for (const id of cardIdsFor(state.expansions)) {
    const total = amount(state.bank, id) + state.players.reduce((n, p) => n + amount(p.hand, id), 0);
    if (total !== start[id]) problems.push(`card ${id}: ${total}, expected ${start[id]}`);
    if (amount(state.bank, id) < 0) problems.push(`bank ${id} negative`);
    for (const p of state.players) if (amount(p.hand, id) < 0) problems.push(`${p.id} ${id} negative`);
  }
  for (const p of state.players) if (sumHand(p.hand) < 0) problems.push(`${p.id} hand negative`);
  if (problems.length) expect(problems).toEqual([]);
}

/** Pieces stay within their supply, no spot holds two of them, and every barbarian is in the supply, on the coast or a prisoner. */
function expectPiecesLegal(state: GameState): void {
  const problems: string[] = [];
  const twice = (ids: string[]) => new Set(ids).size !== ids.length;
  const roads = state.players.flatMap(p => p.roads), ships = state.players.flatMap(p => p.pieces.ships ?? []);
  const ep = state.moduleState.explorersPirates as EpState | undefined;
  for (const p of state.players) {
    // A harbor settlement (Explorers & Pirates) replaces its settlement, which goes back to the supply.
    // A recaptured fortress (Pirate Islands) comes on top of the supply.
    const extra = state.scenarioId === 'pirateIslands' ? 1 : 0;
    if (p.settlements.filter(v => !ep?.harbors[v]).length > GAME_RULES.maxSettlements + extra) problems.push(`${p.id} settlements`);
    if (p.cities.length > GAME_RULES.maxCities) problems.push(`${p.id} cities`);
    if (p.roads.length > GAME_RULES.maxRoads) problems.push(`${p.id} roads`);
    if ((p.pieces.ships ?? []).length > MAX_SHIPS) problems.push(`${p.id} ships`);
    if (!ep) continue;
    // Each player's settlers are in the supply, aboard a ship or waiting in a harbor settlement: never more than they own.
    const aboard = ep.ships.filter(x => x.owner === p.id).flatMap(x => x.cargo);
    const waiting = Object.entries(ep.harbors).filter(([v]) => p.settlements.includes(v)).flatMap(([, pieces]) => pieces);
    if (ep.supply[p.id]!.settlers + [...aboard, ...waiting].filter(c => c === 'settler').length !== EP_RULES.supply.settlers) problems.push(`${p.id} settlers`);
  }
  const barbarians = state.scenarioId === 'barbarianAttack' ? state.moduleState.tradersBarbarians as BarbState : undefined;
  if (barbarians) {
    const { reserve, barb, prisoners } = barbarians;
    if (reserve < 0 || [reserve, ...Object.values(barb), ...Object.values(prisoners)].reduce((a, b) => a + b) !== BARB_RULES.barbarians) problems.push('barbarians');
  }
  if (twice(state.players.flatMap(p => [...p.settlements, ...p.cities]))) problems.push('shared corner');
  if (twice([...roads, ...ships])) problems.push('shared edge');
  for (const e of ships) if (!state.board.edges[e]!.hexes.some(h => state.board.hexes[h]!.terrain === 'sea')) problems.push(`ship on land ${e}`);
  if (problems.length) expect(problems).toEqual([]);
}
const MAX_SHIPS = 15;

export type Case = [name: string, map: string, players: number, expansions: Expansion[], scenario: string | undefined];
export const TRADERS_MAPS: Record<string, string> = { fishermen: 'tb-fishermen', rivers: 'tb-rivers', caravans: 'tb-caravans', barbarianAttack: 'tb-barbarians', tradersBarbarians: 'tb-traders' };
const EXPLORERS = ['landHo', 'pirateLairs', 'fishForCatan', 'spicesForCatan', 'explorersPirates'];
/** The base game and every expansion scenario the lobby offers for this many players. */
export const casesFor = (players: number): Case[] => ([
  [`base ${players}p`, players > 4 ? 'grandIsland' : 'classic', players, [], undefined],
  [`C&K ${players}p`, players > 4 ? 'grandIsland' : 'classic', players, ['citiesKnights'], 'citiesKnights'],
  ...SEAFARERS_SCENARIOS.map((sc): Case => [`Seafarers ${sc} ${players}p`, `seafarers-${sc}`, players, ['seafarers'], sc]),
  ...Object.entries(TRADERS_MAPS).map(([sc, map]): Case => [`T&B ${sc} ${players}p`, map, players, ['tradersBarbarians'], sc]),
  ...EXPLORERS.map((sc): Case => [`E&P ${sc} ${players}p`, `ep-${sc}`, players, ['explorersPirates'], sc])
] satisfies Case[] as Case[]).filter(([, map]) => MAPS.find(m => m.id === map)!.supportedPlayers.includes(players));
export const createCase = ([, map, players, expansions, scenario]: Case, seed: number, timers?: GameState['timers']): GameState =>
  createGame(people(players), map, seed, expansions, scenario, seed, timers);

const IDLE = ['endTurn', 'respondTrade', 'offerTrade', 'cancelTrade', 'bankTrade'];
const VIEWS_EVERY = 50;
/** How often random play tries an option of a command it does not choose: each time at first, so that rare ones count, then now and then. */
const TRIES = 40, TRY_EVERY = 25;
/** Moves from the start of a game after which commands that are not offered are tried only now and then. */
const REFUSALS = 150;
const commandOf = (action: Action) => action.type === 'extension' ? action.command : action.type;
type Option = { id: string; action: Action };
const optionsOf = (state: GameState): Option[] => state.players.flatMap(p => legalActions(state, p.id).map(action => ({ id: p.id, action })));
/** What is offered must be accepted. */
function expectAccepted(state: GameState, { id, action }: Option, random: Random): void {
  try { const next = applyAction(state, id, action, random); expectCardsConserved(next); expectPiecesLegal(next); }
  catch (e) { throw new Error(`Offered but wrong: ${(e as Error).message}: ${JSON.stringify(action)} phase ${state.phase} turn ${state.turn} actor ${id}`); }
}
export const expectOffersAccepted = (state: GameState) => optionsOf(state).forEach(option => expectAccepted(state, option, seededRandom(1)));
/** The same for a sample of the options random play does not choose. `random` is its own, so the game goes on as it would without this. */
function expectSampleAccepted(state: GameState, options: Option[], offered: Map<string, number>, random: Random): void {
  const kinds = new Map<string, Option[]>();
  for (const option of options) {
    const { action } = option; const kind = `${commandOf(action)} ${Object.keys(action.type === 'extension' ? action.payload ?? {} : action)}`;
    const same = kinds.get(kind); if (same) same.push(option); else kinds.set(kind, [option]);
  }
  for (const [kind, same] of kinds) {
    const times = offered.get(kind) ?? 0; offered.set(kind, times + 1);
    if (times < TRIES || times % TRY_EVERY === 0) expectAccepted(state, pick(same, random), random);
  }
}
/** Trade steps a player may repeat or take back at any time, although they are not always listed. */
const REPEATABLE = ['respondTrade', 'offerTrade', 'cancelTrade'];
/** A command a player is not offered must be refused, also when the player was offered it one move ago or another player is offered it now. */
function expectRefused(state: GameState, options: Option[], tried: Option[], random: Random): void {
  const offered = new Set(options.map(({ id, action }) => `${id} ${commandOf(action)}`));
  for (const { id, action } of tried) {
    if (offered.has(`${id} ${commandOf(action)}`) || REPEATABLE.includes(action.type)) continue;
    let accepted = true; try { applyAction(state, id, action, random); } catch { accepted = false; }
    if (accepted) throw new Error(`Not offered but accepted: ${JSON.stringify(action)} phase ${state.phase} turn ${state.turn} actor ${id} pending ${state.pending.map(d => d.kind)}`);
  }
}
/** A name every object inherits. A lookup that finds it takes a made-up card, ship or corner for a real one. */
const INHERITED = 'constructor';
/** An expansion command from the browser with a made-up name in any one of its fields must be refused. */
function expectNamesChecked(state: GameState, options: Option[], random: Random): void {
  for (const { id, action } of new Map(options.map(o => [commandOf(o.action), o])).values()) {
    if (action.type !== 'extension') continue;
    const payload = (action.payload ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(payload).filter(key => typeof payload[key] === 'string')) {
      let accepted = true;
      try { applyAction(state, id, parseAction({ ...action, payload: { ...payload, [key]: INHERITED } }, state), random); } catch { accepted = false; }
      if (accepted) throw new Error(`Accepted ${key} "${INHERITED}": ${JSON.stringify(action)} phase ${state.phase} turn ${state.turn} actor ${id}`);
    }
  }
}
/** One option of each command, as it was and as if the next player sent it, and an end to the turn, whatever is still owed. */
const attemptsOf = (state: GameState, options: Option[]): Option[] => [{ id: state.players[state.turn]!.id, action: { type: 'endTurn' } }, ...[...new Map(options.map(o => [commandOf(o.action), o])).values()].flatMap(o =>
  [o, { ...o, id: state.players[(state.players.findIndex(p => p.id === o.id) + 1) % state.players.length]!.id }])];
type Move = (state: GameState, actor: string, action: Action, step: number) => GameState;
/**
 * Random legal moves by whoever may act, preferring progress over idling, until the game ends or `steps` run out.
 * The rules every game keeps are checked after each move. `seen` collects the commands used.
 */
export function playRandomly(state: GameState, random: Random, steps: number, seen = new Set<string>(),
  move: Move = (s, actor, action) => applyAction(s, actor, action, random)): GameState {
  const offered = new Map<string, number>(), other = seededRandom(steps); let last: Option[] = [];
  for (let step = 0; step < steps && state.phase !== 'finished'; step++) {
    const options = optionsOf(state);
    if (!options.length) throw new Error(`No legal action in phase ${state.phase} (pending ${state.pending.map(d => d.kind)})`);
    expectSampleAccepted(state, options, offered, other);
    if (step < REFUSALS || step % TRY_EVERY === 0) { const now = attemptsOf(state, options); expectRefused(state, options, [...now, ...last], other); expectNamesChecked(state, options, other); last = now; } else last = [];
    const productive = options.filter(o => !IDLE.includes(o.action.type));
    const { id, action } = pick(productive.length && random.int(5) ? productive : options, random);
    seen.add(commandOf(action));
    try { state = move(state, id, action, step); } catch (e) { throw new Error(`${(e as Error).message}: ${JSON.stringify(action)} phase ${state.phase} turn ${state.turn} actor ${id}`); }
    expectCardsConserved(state);
    expectPiecesLegal(state);
    if (step % VIEWS_EVERY === 0) expectViewsHideSecrets(state);
  }
  expectViewsHideSecrets(state);
  return state;
}
