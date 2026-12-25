import { expect, it, vi } from 'vitest';
import { EXPANSIONS, MAPS, TRACKS, applyAction, ck, createGame, legalActions, pick, playerView, seededRandom, type Action, type EpState, type GameState } from '@hex/rules';
import { SCENES } from '../../../tests/e2e/asset-scenes';
import type { MenuItem } from '../src/actions';
import type { ModuleContext } from '../src/modules';
import type { VisibleGame } from '../src/types';

// The client reads its server address from the page it runs on.
vi.stubGlobal('location', new URL('http://localhost'));
const { DEVELOPMENT, TRADE, begin, locate, menusFor, openChoices } = await import('../src/actions');
const { clientModulesFor } = await import('../src/modules');
await Promise.all([import('../src/seafarers'), import('../src/ck'), import('../src/tb'), import('../src/ep')]);

/** Every legal expansion action must be playable by clicking: from a menu or an open prompt, through its choices, to the very same action. */
type Extension = Extract<Action, { type: 'extension' }>;
const SEEDS = [1, 2], PLAYERS = 4, TOP_UP_EVERY = 12, TOP_UP = 5, END_TURN_ONE_IN = 8;
/** Long enough for each expansion's rarer decisions; Explorers & Pirates lists every reachable edge, so its steps are slow. */
const STEPS: Record<string, number> = { citiesKnights: 1000, seafarers: 450, tradersBarbarians: 450, explorersPirates: 110 };
const PASSIVE = ['endTurn', 'respondTrade', 'offerTrade', 'bankTrade', 'buyDevelopment'];
const payloadOf = (action: Extension) => (action.payload ?? {}) as Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function context(state: GameState, viewerId: string) {
  const sent: Action[] = []; const game = structuredClone(playerView(state, viewerId)) as VisibleGame;
  const ctx = { snapshot: {}, game, viewerId, self: game.players.find(p => p.id === viewerId), isTurn: state.players[state.turn]!.id === viewerId, mode: null, selection: null,
    act: (action: Action) => { sent.push(action); } } as unknown as ModuleContext;
  ctx.setMode = mode => { ctx.mode = mode; }; ctx.setSelection = selection => { ctx.selection = selection; };
  return { ctx, sent };
}
/** The places the table really offers: a point on the board, the trade panel, the development button, or a card in hand. */
const reachable = (ctx: ModuleContext, at: string) => Boolean(locate(ctx, at)) || at === TRADE || at === DEVELOPMENT
  || clientModulesFor(ctx.game.expansions).some(module => module.hand?.(ctx).some(card => card.at === at));

function clickThrough(state: GameState, viewerId: string, action: Extension): string | undefined {
  const { ctx, sent } = context(state, viewerId); const payload = payloadOf(action);
  const settles = (chosen: Record<string, unknown> = {}) => Object.entries(chosen).every(([key, value]) => same(payload[key], value));
  if (!openChoices(ctx).some(group => group.pick.command === action.command)) {
    const item = [...menusFor(ctx)].flatMap(([at, items]): MenuItem[] => reachable(ctx, at) ? items : []).find(i => i.allowed && i.command === action.command && settles(i.chosen));
    // A piece can also be bought from the dock, which asks for the spot.
    const bought = clientModulesFor(ctx.game.expansions).some(module => module.purchases?.some(p => p.command === action.command));
    if (!item && !bought) return 'nothing to click';
    begin(ctx, action.command, item?.chosen);
  }
  for (let step = 0; step < 6 && !sent.length; step++) {
    const group = openChoices(ctx).find(g => g.pick.command === action.command); if (!group) return 'the choice closed early';
    begin(ctx, action.command, group.key ? { ...group.pick.chosen, [group.key]: payload[group.key] } : group.pick.chosen);
  }
  return sent.length === 1 && same(payloadOf(sent[0] as Extension), payload) ? undefined : `sent ${JSON.stringify(sent)}`;
}

const scenarios = EXPANSIONS.flatMap(expansion => expansion.scenarios.map(scenario => [expansion.id, scenario] as const));
it.each(scenarios)('%s %s: every legal action can be played by clicking', (expansion, scenario) => {
  const seen = new Map<string, number>();
  for (const seed of SEEDS) {
    const random = seededRandom(seed);
    const map = MAPS.find(m => m.scenario === scenario) ?? MAPS.find(m => !m.expansions.length && m.supportedPlayers.includes(PLAYERS))!;
    let state = createGame(Array.from({ length: PLAYERS }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#888' })), map.id, seed, [expansion], scenario, seed);
    for (let step = 0; step < STEPS[expansion]! && state.phase !== 'finished'; step++) {
      // Full hands open the costly actions that random play rarely reaches.
      if (step % TOP_UP_EVERY === 0 && state.phase === 'action') for (const p of state.players) {
        for (const id of Object.keys(p.hand)) p.hand[id] = Math.max(p.hand[id]!, TOP_UP);
        if (expansion === 'citiesKnights') { const { decks, progress } = ck(state); const deck = decks[pick([...TRACKS], random)]; if (deck.length && progress[p.id]!.length < 3) progress[p.id]!.push(deck.shift()!); }
      }
      const options = state.players.flatMap(p => legalActions(state, p.id).map(action => ({ id: p.id, action })));
      // One play of each kind per state: the kinds are the commands with the same payload keys.
      const kinds = new Map<string, typeof options[number]>();
      for (const option of options) if (option.action.type === 'extension') {
        const payload = payloadOf(option.action); const key = `${option.id} ${option.action.command} ${Object.keys(payload)} ${payload.kind ?? payload.track ?? payload.card ?? ''}`;
        if (!kinds.has(key) || random.int(4) === 0) kinds.set(key, option);
      }
      for (const { id, action } of kinds.values()) {
        expect(clickThrough(state, id, action as Extension), `${JSON.stringify(action)} in phase ${state.phase}`).toBeUndefined();
      }
      const productive = options.filter(o => !PASSIVE.includes(o.action.type)); const extension = productive.filter(o => o.action.type === 'extension');
      // Lean towards the command played least so far, so rare ones come up.
      const command = (o: typeof options[number]) => (o.action as Extension).command; const count = (o: typeof options[number]) => seen.get(command(o)) ?? 0;
      const rare = Math.min(...extension.map(count)); const from = extension.length && random.int(2) ? extension.filter(o => count(o) === rare) : productive.length && random.int(6) ? productive : options;
      const end = options.find(o => o.action.type === 'endTurn' && random.int(END_TURN_ONE_IN) === 0);
      const choice = end ?? pick(from, random); if (choice.action.type === 'extension') seen.set(command(choice), count(choice) + 1);
      state = applyAction(state, choice.id, choice.action, random);
    }
  }
  const missed = Object.keys(clientModulesFor([expansion])[0]!.actions!.titles).filter(command => !seen.has(command));
  console.log(`${scenario} never came up: ${missed.join(' ') || 'nothing'}`);
}, 60_000);

/** Plays one action of each command every player may use now, and returns those commands. */
function clickEach(state: GameState): Set<string> {
  const seen = new Set<string>();
  for (const p of state.players) for (const action of legalActions(state, p.id)) {
    if (action.type !== 'extension' || seen.has(action.command)) continue;
    seen.add(action.command); expect(clickThrough(state, p.id, action), JSON.stringify(action)).toBeUndefined();
  }
  return seen;
}
const IDS = Array.from({ length: PLAYERS }, (_, i) => `p${i}`);
const scene = (name: string) => SCENES.find(s => s.name === name)!.build(IDS);

it('Cities & Knights: decisions that random games rarely reach', () => {
  const [me, rival] = IDS as [string, string]; const state = scene('cities-knights-trade'); const c = ck(state);
  const [from, knight] = Object.entries(c.knights).find(([, k]) => k.owner === me)!; Object.assign(knight, { level: 3, active: true });
  // A weaker rival stands one road further on.
  const edge = state.board.vertices[from]!.edges.map(e => state.board.edges[e]!).find(e => !state.players.some(p => p.roads.includes(e.id)) && ![e.a, e.b].some(v => v !== from && (c.knights[v] || state.players.some(p => [...p.settlements, ...p.cities].includes(v)))))!;
  const to = edge.a === from ? edge.b : edge.a; state.players[0]!.roads.push(edge.id); c.knights[to] = { owner: rival, level: 1, active: false }; state.players[1]!.pieces.knights!.push(to);
  expect(clickEach(state)).toContain('displaceKnight');
  const ask = (kind: string, data?: unknown) => { const next = structuredClone(state); next.pending = [{ id: 1, kind, player: me, ...(data ? { data } : {}) }]; return clickEach(next); };
  expect(ask('ckDraw')).toContain('drawDeck');
  expect(ask('ckRelocate', { from, level: 1, active: false })).toContain('relocate');
  expect(ask('ckPlace', { level: 2, active: true })).toContain('placeKnight');
});
it('Traders & Barbarians: giving the boot away and placing a wagon', () => {
  const lake = scene('fishermen'); for (const p of lake.players) p.victoryPoints = 5;
  expect(clickEach(lake)).toContain('giveBoot');
  const caravans = scene('caravans'); caravans.pending = [{ id: 1, kind: 'tbWagon', player: IDS[0]! }];
  expect(clickEach(caravans)).toContain('placeWagon');
});
it('Explorers & Pirates: a ship beside each kind of place offers what it can do there', () => {
  const me = IDS[0]!; const state = scene('explorers-pirates'); const s = state.moduleState.explorersPirates as EpState;
  for (const id of Object.keys(state.players[0]!.hand)) state.players[0]!.hand[id] = TOP_UP;
  const edgeAt = (hex: string) => Object.values(state.board.edges).find(e => e.hexes.includes(hex) && e.hexes.some(h => h !== hex && state.board.hexes[h]!.terrain === 'sea' && h !== s.council))!.id;
  const [lair, open] = Object.keys(s.lairs); s.lairs[lair!] = { crews: { [me]: 1 }, captured: true, resolved: true }; s.lairs[open!] = { crews: {}, captured: false, resolved: false };
  const farm = Object.keys(s.farms)[0]!; s.farms[farm] = { ...s.farms[farm]!, crews: [], sacks: [me] };
  const gold = Object.keys(s.farms)[1]!; s.farms[gold] = { ...s.farms[gold]!, ability: 'gold', crews: [me] };
  const haul = Object.keys(s.shoals)[0]!; s.hauls = [haul];
  const sea = Object.values(state.board.hexes).find(h => h.terrain === 'sea' && !(h.id in s.shoals))!.id; s.pirate = { owner: IDS[1]!, hex: sea };
  const stops: [string, EpState['ships'][number]['cargo']][] = [[lair!, []], [open!, ['crew']], [farm, ['crew']], [haul, []], [s.council, ['fish']], [sea, ['settler']]];
  s.ships = stops.map(([hex, cargo], i) => ({ id: `${i + 1}`, owner: me, edge: hex === sea || hex === s.council ? Object.values(state.board.edges).find(e => e.hexes.includes(hex))!.id : edgeAt(hex), cargo, used: 0, boosted: false, paid: false, stopped: false }));
  s.supply[me]!.ships = 0;
  const seen = clickEach(state);
  for (const command of ['loadCrew', 'unloadCrew', 'loadSpice', 'loadFish', 'deliver', 'chase', 'fastGold', 'recall', 'fish']) expect(seen, 'the state offers it').toContain(command);
});
