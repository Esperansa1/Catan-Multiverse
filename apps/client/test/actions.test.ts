import { expect, it } from 'vitest';
import { ck, type EpState } from '@hex/rules';
import { SCENES } from '../../../tests/e2e/asset-scenes';
import { PLAYERS, TOP_UP, clickEach, playByClicking } from './clicks';

playByClicking();

const IDS = Array.from({ length: PLAYERS }, (_, i) => `p${i}`);
const scene = (name: string) => SCENES.find(s => s.name === name)!.build(IDS);

it('Cities & Knights: decisions that random games rarely reach', () => {
  const [me, rival] = IDS as [string, string]; const state = scene('cities-knights-trade'); const c = ck(state);
  const [from, knight] = Object.entries(c.knights).find(([, k]) => k.owner === me)!; Object.assign(knight, { level: 3, active: true });
  // A weaker rival stands one road further on.
  const edge = state.board.vertices[from]!.edges.map(e => state.board.edges[e]!).find(e => !state.players.some(p => p.roads.includes(e.id)) && ![e.a, e.b].some(v => v !== from && (c.knights[v] || state.players.some(p => [...p.settlements, ...p.cities].includes(v)))))!;
  const to = edge.a === from ? edge.b : edge.a; state.players[0]!.roads.push(edge.id); c.knights[to] = { owner: rival, level: 1, active: false }; state.players[1]!.pieces.knights!.push(to);
  expect(clickEach(state)).toContain('displaceKnight');
  c.turn.crane = true; // the next improvement costs one card less
  expect(clickEach(state)).toContain('improve');
  c.turn.crane = false;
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
