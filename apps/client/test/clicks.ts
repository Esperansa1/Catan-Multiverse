import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, EXPANSIONS, MAPS, NO_TIMERS, TRACKS, applyAction, ck, createGame, legalActions, pick, playerView, seededRandom, type Action, type GameState } from '@hex/rules';
import type { MenuItem } from '../src/actions';
import type { ModuleContext } from '../src/modules';
import type { Snapshot, VisibleGame } from '../src/types';

// The client reads its server address from the page it runs on.
vi.stubGlobal('location', new URL('http://localhost'));
vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('innerWidth', 1600);
vi.stubGlobal('innerHeight', 1000);
const { DEVELOPMENT, TRADE, begin, locate, menusFor, openChoices } = await import('../src/actions');
const { clientModulesFor } = await import('../src/modules');
const { Table } = await import('../src/Table');
await Promise.all([import('../src/seafarers'), import('../src/ck'), import('../src/tb'), import('../src/ep')]);

/** Every legal expansion action must be playable by clicking: from a menu or an open prompt, through its choices, to the very same action. */
type Extension = Extract<Action, { type: 'extension' }>;
export const PLAYERS = 4, TOP_UP = 5;
const SEED = 3, TOP_UP_EVERY = 12, END_TURN_ONE_IN = 8;
/** Long enough for each expansion's rarer decisions; Explorers & Pirates lists every reachable edge, so its steps are slow. */
const STEPS: Record<string, number> = { citiesKnights: 700, seafarers: 300, tradersBarbarians: 300, explorersPirates: 240 };
/** How often each kind of action is clicked: each time at first, so that rare ones count, then now and then. */
const CLICKS = 12, CLICK_EVERY = 25;
const PASSIVE = ['endTurn', 'respondTrade', 'offerTrade', 'bankTrade', 'buyDevelopment'];
const payloadOf = (action: Extension) => (action.payload ?? {}) as Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What a viewer sees and can open before clicking anything. Built once per state and viewer: every click starts from the same table. */
function tableOf(state: GameState, viewerId: string) {
  const game = playerView(state, viewerId) as VisibleGame; const { ctx } = context(state, viewerId, game);
  return { game, asked: openChoices(ctx).map(group => group.pick.command), items: [...menusFor(ctx)].flatMap(([at, items]): MenuItem[] => reachable(ctx, at) ? items : []) };
}
type Tables = Map<string, ReturnType<typeof tableOf>>;
function context(state: GameState, viewerId: string, game: VisibleGame) {
  const sent: Action[] = [];
  const ctx = { snapshot: {}, game, viewerId, self: game.players.find(p => p.id === viewerId), isTurn: state.players[state.turn]!.id === viewerId, mode: null, selection: null,
    act: (action: Action) => { sent.push(action); } } as unknown as ModuleContext;
  ctx.setMode = mode => { ctx.mode = mode; }; ctx.setSelection = selection => { ctx.selection = selection; };
  return { ctx, sent };
}
/** The places the table really offers: a point on the board, the trade panel, the development button, or a card in hand. */
const reachable = (ctx: ModuleContext, at: string) => Boolean(locate(ctx, at)) || at === TRADE || at === DEVELOPMENT
  || clientModulesFor(ctx.game.expansions).some(module => module.hand?.(ctx).some(card => card.at === at));

function clickThrough(state: GameState, viewerId: string, action: Extension, tables: Tables): string | undefined {
  const table = tables.get(viewerId) ?? tables.set(viewerId, tableOf(state, viewerId)).get(viewerId)!;
  const { ctx, sent } = context(state, viewerId, table.game); const payload = payloadOf(action);
  const settles = (chosen: Record<string, unknown> = {}) => Object.entries(chosen).every(([key, value]) => same(payload[key], value));
  if (!table.asked.includes(action.command)) {
    const item = table.items.find(i => i.allowed && i.command === action.command && settles(i.chosen));
    // A piece can also be bought from the dock, which asks for the spot.
    const bought = clientModulesFor(ctx.game.expansions).some(module => module.purchases?.some(p => p.command === action.command));
    if (!item && !bought) return 'nothing to click';
    begin(ctx, action.command, item?.chosen);
  }
  for (let step = 0; step < 6 && !sent.length; step++) {
    const group = openChoices(ctx).find(g => g.pick.command === action.command); if (!group) return 'the choice closed early';
    begin(ctx, action.command, group.key ? { ...group.pick.chosen, [group.key]: payload[group.key] } : group.pick.chosen);
  }
  if (sent.length !== 1 || !same(payloadOf(sent[0] as Extension), payload)) return `sent ${JSON.stringify(sent)}`;
  try { applyAction(state, viewerId, action, seededRandom(1)); } catch (e) { return `offered, but refused: ${(e as Error).message}`; }
}

/** How often a game's table is drawn, for each player and a spectator in turn. */
const DRAW_EVERY = 50, VIEWERS = [...Array.from({ length: PLAYERS }, (_, i) => `p${i}`), 'spectator:test'];
/** The table as HTML. A drawing that crashes fails here for every scenario; in the browser, one scenario per expansion plays a whole game. */
function draw(state: GameState, viewerId: string): string {
  const spectator = !state.players.some(p => p.id === viewerId);
  const snapshot: Snapshot = { roomId: 'ROOM', viewerId, hostId: state.players[0]!.id, seats: state.players.map(({ id, name, color, connected }) => ({ id, name, color, connected, ready: true })),
    sandbox: false, mapId: state.mapId, seed: state.seed, maps: MAPS, expansion: state.expansions[0], scenario: state.scenarioId, timers: NO_TIMERS, serverNow: 0, expansions: [...EXPANSIONS],
    maxPlayers: state.players.length, settings: DEFAULT_SETTINGS, defaultTarget: state.targetScore, chat: [], spectator, replays: [] };
  const none = () => undefined;
  return renderToStaticMarkup(createElement(Table, { snapshot, game: playerView(state, viewerId) as VisibleGame, error: '', flights: [], clockOffset: 0,
    send: none, act: none, leave: none, records: {}, requestReplay: none }));
}

/** A random game of each scenario, clicking the actions it offers at every step. */
export const playByClicking = () => it.each(EXPANSIONS.flatMap(e => e.scenarios.map(scenario => [e.id, scenario] as const)))('%s %s: every legal action can be played by clicking', (expansion, scenario) => {
  const seen = new Map<string, number>(), offered = new Map<string, number>();
  const random = seededRandom(SEED);
  const map = MAPS.find(m => m.scenario === scenario) ?? MAPS.find(m => !m.expansions.length && m.supportedPlayers.includes(PLAYERS))!;
  let state = createGame(Array.from({ length: PLAYERS }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#888' })), map.id, SEED, [expansion], scenario, SEED);
  for (let step = 0; step < STEPS[expansion]! && state.phase !== 'finished'; step++) {
    // Full hands open the costly actions that random play rarely reaches.
    if (step % TOP_UP_EVERY === 0 && state.phase === 'action') for (const p of state.players) {
      for (const id of Object.keys(p.hand)) p.hand[id] = Math.max(p.hand[id]!, TOP_UP);
      if (expansion === 'citiesKnights') { const { decks, progress } = ck(state); const deck = decks[pick([...TRACKS], random)]; if (deck.length && progress[p.id]!.length < 3) progress[p.id]!.push(deck.shift()!); }
    }
    if (step % DRAW_EVERY === 0) expect(draw(state, VIEWERS[step / DRAW_EVERY % VIEWERS.length]!), `phase ${state.phase}`).toMatch(/<svg[^>]* class="board/);
    const options = state.players.flatMap(p => legalActions(state, p.id).map(action => ({ id: p.id, action })));
    // One play of each kind per state: the kinds are the commands with the same payload keys.
    const kinds = new Map<string, typeof options[number]>();
    for (const option of options) if (option.action.type === 'extension') {
      const payload = payloadOf(option.action); const key = `${option.id} ${option.action.command} ${Object.keys(payload)} ${payload.kind ?? payload.track ?? payload.card ?? ''}`;
      if (!kinds.has(key) || random.int(4) === 0) kinds.set(key, option);
    }
    const tables: Tables = new Map();
    for (const [kind, { id, action }] of kinds) {
      const shape = kind.slice(id.length), times = offered.get(shape) ?? 0; offered.set(shape, times + 1); // whoever plays it
      if (times >= CLICKS && times % CLICK_EVERY) continue;
      expect(clickThrough(state, id, action as Extension, tables), `${JSON.stringify(action)} in phase ${state.phase}`).toBeUndefined();
    }
    const productive = options.filter(o => !PASSIVE.includes(o.action.type)); const extension = productive.filter(o => o.action.type === 'extension');
    // Lean towards the command played least so far, so rare ones come up.
    const command = (o: typeof options[number]) => (o.action as Extension).command; const count = (o: typeof options[number]) => seen.get(command(o)) ?? 0;
    const rare = Math.min(...extension.map(count)); const from = extension.length && random.int(2) ? extension.filter(o => count(o) === rare) : productive.length && random.int(6) ? productive : options;
    const end = options.find(o => o.action.type === 'endTurn' && random.int(END_TURN_ONE_IN) === 0);
    const choice = end ?? pick(from, random); if (choice.action.type === 'extension') seen.set(command(choice), count(choice) + 1);
    state = applyAction(state, choice.id, choice.action, random);
  }
  expect(draw({ ...state, phase: 'finished', winner: 'p1', pending: [] }, 'p0')).toContain('P1 wins');
  const missed = Object.keys(clientModulesFor([expansion])[0]!.actions!.titles).filter(command => !seen.has(command));
  console.log(`${scenario} never came up: ${missed.join(' ') || 'nothing'}`);
}, 60_000);

/** Plays one action of each command, and of each shape of its payload, that a player may use now, and returns those commands. */
export function clickEach(state: GameState): Set<string> {
  const seen = new Set<string>(), kinds = new Set<string>(); const tables: Tables = new Map();
  for (const p of state.players) for (const action of legalActions(state, p.id)) {
    if (action.type !== 'extension') continue;
    const kind = `${action.command} ${Object.keys(payloadOf(action))}`; if (kinds.has(kind)) continue;
    kinds.add(kind); seen.add(action.command); expect(clickThrough(state, p.id, action, tables), JSON.stringify(action)).toBeUndefined();
  }
  return seen;
}
