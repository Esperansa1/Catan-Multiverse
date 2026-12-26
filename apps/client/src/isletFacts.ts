import { GAME_RULES, hooksFor, sumHand, type GameState } from '@hex/rules';
import { SEAT_PAINT } from './art';
import { GAME_ART, bankLabel, cardAsset, cardLabel } from './constants';
import type { Award, IsletFacts } from './IsletCard';
import { clientModulesFor, type Info, type ModuleContext } from './modules';
import type { SelfPlayer, VisibleGame } from './types';

/** What the table shows about each player and the bank: on the flat board's islets, and at their places around the 3D table. */

export const playerInfo = (ctx: ModuleContext, id: string): Info[] => clientModulesFor(ctx.game.expansions).flatMap(module => module.playerInfo?.(ctx, id) ?? []);
const bankInfo = (ctx: ModuleContext): Info[] => clientModulesFor(ctx.game.expansions).flatMap(module => module.bankInfo?.(ctx) ?? []);
const hasDevelopment = (game: VisibleGame) => !clientModulesFor(game.expansions).some(module => module.noDevelopment);

/** The viewer's place comes first, then the others in turn order; a spectator sits with the first player. */
export function spotOf<T>({ game, viewerId }: Pick<ModuleContext, 'game' | 'viewerId'>, spots: readonly T[], seat: number): T {
  const viewerSeat = Math.max(0, game.players.findIndex(player => player.id === viewerId));
  return spots[(seat - viewerSeat + game.players.length) % game.players.length]!;
}

/** The pieces a player can still build. */
export function supplyOf(game: VisibleGame, player?: Pick<SelfPlayer, 'roads' | 'settlements' | 'cities'>) {
  return { road: GAME_RULES.maxRoads - (player?.roads.length ?? 0), settlement: GAME_RULES.maxSettlements - (player ? hooksFor(game).settlementPieces(game as unknown as GameState, player as SelfPlayer) : 0),
    city: GAME_RULES.maxCities - (player?.cities.length ?? 0) };
}

export function playerFacts(ctx: ModuleContext, seat: number) {
  const { game, snapshot, viewerId } = ctx, player = game.players[seat]!, isSelf = player.id === viewerId, development = hasDevelopment(game);
  const awards = ([['road', game.longestRoad], ['army', game.largestArmy]] as const).filter(([, holder]) => holder === player.id).map(([award]): Award => award);
  const resources: Info = { icon: GAME_ART.resourceBack, value: isSelf ? sumHand((player as SelfPlayer).hand) : player.resourceCount ?? 0, label: 'resource cards' };
  const developments: Info[] = development ? [{ icon: GAME_ART.developmentBack, value: isSelf ? (player as SelfPlayer).development.length : player.developmentCount ?? 0, label: 'development cards' }] : [];
  const knights: Info[] = development ? [{ icon: awards.includes('army') ? GAME_ART.largestArmyHeld : GAME_ART.largestArmy, value: player.playedKnights, label: 'Knights played' }] : [];
  const roads: Info = { icon: awards.includes('road') ? GAME_ART.longestRoadHeld : GAME_ART.longestRoad, value: game.roadLengths?.[player.id] ?? 0, label: 'Connected roads' };
  const extra = playerInfo(ctx, player.id), points = { value: player.victoryPoints, paint: SEAT_PAINT[seat]! }, current = seat === game.turn;
  const words: IsletFacts = { title: player.name, points, line: snapshot.sandbox ? `${player.victoryPoints} victory points` : `${player.victoryPoints} of ${game.targetScore} victory points`, awards, info: [resources, ...developments, ...knights, roads, ...extra] };
  return { player, isSelf, current, awards, resources, developments, knights, roads, extra, points, words,
    /** Who sits there, in words. */
    label: `${player.name}${isSelf ? ' (you)' : ''}${current ? ', taking a turn' : ''}${player.connected ? '' : ', offline'}` };
}

export function bankFacts(ctx: ModuleContext) {
  const { game, snapshot } = ctx;
  const piles: (Info & { data: Record<string, string> })[] = [...game.cardTypes.map(({ id }) => ({ icon: cardAsset(id), value: bankLabel(game, id), label: cardLabel(id), data: { 'data-bank-resource': id } })),
    ...hasDevelopment(game) ? [{ icon: GAME_ART.developmentBack, value: game.developmentRemaining, label: 'Development cards', data: { 'data-bank-development': '' } }] : []];
  const extra = bankInfo(ctx);
  const words: IsletFacts = { title: 'the bank', line: snapshot.sandbox ? 'What is left to take' : `First to ${game.targetScore} points wins`, awards: [], info: [...piles, ...extra] };
  return { piles, extra, words };
}
