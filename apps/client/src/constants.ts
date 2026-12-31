import { Development, Terrain, amount, type RobberId } from '@hex/rules';
import { clientCardArt } from './modules';
import type { VisibleGame } from './types';

export const COPY = {
  create: 'Create a private table', join: 'Join a table',
  ready: 'Ready to sail',
  setupSettlement: 'Place a settlement', setupRoad: 'Place a road', roll: 'Roll the dice',
  discard: 'Discard half your cards', robber: 'Move the robber', action: 'Trade and build', finished: 'Game over',
  discardCards: 'Discard cards',
  freeRoad: 'Free road'
} as const;
/** Status line while Road Building roads are being placed, e.g. "Place your free roads (1 of 2)". */
export const freeRoadStatus = (next: number, total: number) => `Place your free ${total === 1 ? 'road' : 'roads'} (${next} of ${total})`;
export const RULES_URL = 'https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf';
/** Longest player name the server keeps. */
export const NAME_MAX = 24;
const SOCKET_ORIGIN = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//`;
const CONFIGURED_SERVER = import.meta.env.VITE_SERVER_URL as string | undefined;
/** A path means the page's own address, where Docker's nginx passes it on to the game server. */
export const SERVER_URL = CONFIGURED_SERVER?.startsWith('/') ? `${SOCKET_ORIGIN}${location.host}${CONFIGURED_SERVER}`
  : CONFIGURED_SERVER || `${SOCKET_ORIGIN}${location.hostname}:2567`;
export const RESOURCE_LABELS = { brick: 'Brick', lumber: 'Lumber', wool: 'Wool', grain: 'Grain', ore: 'Ore' } as const;
const ASSET_ROOT = import.meta.env.BASE_URL.replace(/\/$/, '');
export const RESOURCE_ASSETS = {
  brick: `${ASSET_ROOT}/card_brick.svg`,
  lumber: `${ASSET_ROOT}/card_lumber.svg`,
  wool: `${ASSET_ROOT}/card_wool.svg`,
  grain: `${ASSET_ROOT}/card_grain.svg`,
  ore: `${ASSET_ROOT}/card_ore.svg`
} as const;
export const BUILD_ASSETS = {
  road: `${ASSET_ROOT}/road_gold.svg`,
  settlement: `${ASSET_ROOT}/settlement_gold.svg`,
  city: `${ASSET_ROOT}/city_gold.svg`
} as const;
export const PLAYER_PIECE_ASSETS = [
  { road: `${ASSET_ROOT}/road_red.svg`, settlement: `${ASSET_ROOT}/settlement_red.svg`, city: `${ASSET_ROOT}/city_red.svg` },
  { road: `${ASSET_ROOT}/road_green.svg`, settlement: `${ASSET_ROOT}/settlement_green.svg`, city: `${ASSET_ROOT}/city_green.svg` },
  { road: `${ASSET_ROOT}/road_orange.svg`, settlement: `${ASSET_ROOT}/settlement_orange.svg`, city: `${ASSET_ROOT}/city_orange.svg` },
  { road: `${ASSET_ROOT}/road_blue.svg`, settlement: `${ASSET_ROOT}/settlement_blue.svg`, city: `${ASSET_ROOT}/city_blue.svg` },
  { road: `${ASSET_ROOT}/road_purple.svg`, settlement: `${ASSET_ROOT}/settlement_purple.svg`, city: `${ASSET_ROOT}/city_purple.svg` },
  { road: `${ASSET_ROOT}/road_teal.svg`, settlement: `${ASSET_ROOT}/settlement_teal.svg`, city: `${ASSET_ROOT}/city_teal.svg` }
] as const;
export const PORT_ASSETS = {
  any: `${ASSET_ROOT}/port.svg`,
  brick: `${ASSET_ROOT}/port_brick.svg`, lumber: `${ASSET_ROOT}/port_lumber.svg`,
  wool: `${ASSET_ROOT}/port_wool.svg`, grain: `${ASSET_ROOT}/port_grain.svg`,
  ore: `${ASSET_ROOT}/port_ore.svg`
} as const;
export const DEVELOPMENT_ASSETS: Record<Development, string> = {
  knight: `${ASSET_ROOT}/card_knight.svg`,
  roadBuilding: `${ASSET_ROOT}/card_roadbuilding.svg`,
  yearPlenty: `${ASSET_ROOT}/card_yearofplenty.svg`,
  monopoly: `${ASSET_ROOT}/card_monopoly.svg`,
  victoryPoint: `${ASSET_ROOT}/card_vp.svg`
};
export const GAME_ART = {
  robber: `${ASSET_ROOT}/icon_robber.svg`,
  developmentBack: `${ASSET_ROOT}/card_devcardback.svg`,
  resourceBack: `${ASSET_ROOT}/card_rescardback.svg`,
  bank: `${ASSET_ROOT}/bank.svg`,
  trade: `${ASSET_ROOT}/icon_trade.svg`,
  endTurn: `${ASSET_ROOT}/icon_pass_turn.svg`,
  settings: `${ASSET_ROOT}/icon_settings.svg`,
  wildcard: `${ASSET_ROOT}/icon_question_mark.svg`,
  largestArmy: `${ASSET_ROOT}/icon_largest_army.svg`,
  largestArmyHeld: `${ASSET_ROOT}/icon_largest_army_highlight.svg`,
  longestRoad: `${ASSET_ROOT}/icon_longest_road.svg`,
  longestRoadHeld: `${ASSET_ROOT}/icon_longest_road_highlight.svg`,
  hourglass: `${ASSET_ROOT}/icon_hourglass.svg`,
  book: `${ASSET_ROOT}/icon_book.svg`
} as const;
export const DICE_ASSETS = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map(value => [value, `${ASSET_ROOT}/dice_${value}.svg`])
) as Record<number, string>;
export const TERRAIN_ASSETS: Partial<Record<Terrain, string>> = {
  brick: '/tile_brick.svg',
  lumber: '/tile_lumber.svg',
  wool: '/generated_tile_wool.svg',
  grain: '/generated_tile_grain.svg',
  ore: '/generated_tile_ore.svg',
  desert: '/tile_desert.svg',
  gold: '/exp/tile_gold.svg',
  fog: '/exp/tile_fog.svg'
};
export const cardLabel = (id: string): string => (RESOURCE_LABELS as Record<string, string>)[id] ?? clientCardArt(id)?.label ?? id;
export const cardAsset = (id: string): string => (RESOURCE_ASSETS as Record<string, string>)[id] ?? clientCardArt(id)?.asset ?? GAME_ART.resourceBack;
export const TERRAIN = {
  brick: { label: 'Hills', color: '#b46d55' }, lumber: { label: 'Forest', color: '#598673' },
  wool: { label: 'Pasture', color: '#a4b77e' }, grain: { label: 'Fields', color: '#d7b867' },
  ore: { label: 'Mountains', color: '#8b9699' }, desert: { label: 'Desert', color: '#d9c49a' },
  sea: { label: 'Sea', color: '#0875ad' }, gold: { label: 'Gold', color: '#e0b43a' }, fog: { label: 'Fog', color: '#aeb8bd' }
} as const;
/** With the hide-bank house rule a pile shows only 1 (has cards) or 0; the server then decides whether it has enough. */
export const bankHas = (game: VisibleGame, id: string, count = 1) =>
  game.settings.hideBank ? amount(game.bank, id) > 0 : amount(game.bank, id) >= count;
export const bankLabel = (game: VisibleGame, id: string) =>
  game.settings.hideBank ? (amount(game.bank, id) > 0 ? '?' : '0') : String(amount(game.bank, id));
/** Pictures for the lobby's game mode tiles. */
export const MODE_ASSETS: Record<string, string> = {
  base: `${ASSET_ROOT}/base.svg`, base56: `${ASSET_ROOT}/56player.svg`,
  seafarers: `${ASSET_ROOT}/seafarers.svg`, citiesKnights: `${ASSET_ROOT}/cities_and_knights.svg`,
  tradersBarbarians: `${ASSET_ROOT}/traders_barbarians.svg`, explorersPirates: `${ASSET_ROOT}/explorers_pirates.svg`
};
/** What each game mode adds, in one line. */
export const MODE_DETAILS: Record<string, string> = {
  base: 'Settle one island and trade', base56: 'A larger island for a full table',
  seafarers: 'Build ships and find new islands', citiesKnights: 'Knights guard growing cities',
  tradersBarbarians: 'Five short scenarios', explorersPirates: 'Sail out from a home harbour'
};
/**
 * The robbers the host can choose from. The flat board draws `asset`; the 3D table builds all but the classic one from `robbers/<id>.glb`.
 * `after` is the model one was made from, when its licence (CC BY) asks for a credit; docs/ART.md has the details.
 */
export const ROBBER_LOOKS: Record<RobberId, { name: string; asset: string; after?: { title: string; author: string; url: string } }> = {
  classic: { name: 'Classic', asset: GAME_ART.robber },
  burglar: { name: 'Burglar', asset: `${ASSET_ROOT}/icon_robber_burglar.svg` },
  woolly: { name: 'Woolly hat', asset: `${ASSET_ROOT}/icon_robber_woolly.svg` },
  sack: { name: 'In the sack', asset: `${ASSET_ROOT}/icon_robber_sack.svg` },
  gnome: { name: 'Gnome', asset: `${ASSET_ROOT}/icon_robber_gnome.svg`, after: { title: 'Merk, Gnome explorer', author: 'Thomas DR', url: 'https://poly.pizza/m/9TdQV2fc24t' } },
  convict: { name: 'Convict', asset: `${ASSET_ROOT}/icon_robber_convict.svg`, after: { title: 'Prisoner', author: 'J-Toastie', url: 'https://poly.pizza/m/5X70x024kR' } },
  assassin: { name: 'Assassin', asset: `${ASSET_ROOT}/icon_robber_assassin.svg`, after: { title: 'Cloaked Assassin', author: 'Thomas DR', url: 'https://poly.pizza/m/6o_T1kAF_C5' } },
  pirate: { name: 'Pirate captain', asset: `${ASSET_ROOT}/icon_robber_pirate.svg` },
  ninja: { name: 'Ninja', asset: `${ASSET_ROOT}/icon_robber_ninja.svg` }
};
export const robberArt = (game: { settings: { robber: RobberId } }): string => ROBBER_LOOKS[game.settings.robber].asset;
/** What the 3D table calls this robber. */
export const robberPiece = (id: RobberId): string => id === 'classic' ? 'robber' : `robber_${id}`;
/** Scenarios nobody is robbed in by a piece on the board, so there is none to choose. */
const NO_ROBBER: readonly string[] = ['pirateIslands', 'barbarianAttack', 'tradersBarbarians'];
export const hasRobber = (expansion: string | undefined, scenario: string): boolean => expansion !== 'explorersPirates' && !NO_ROBBER.includes(scenario);
/** Icons for the house-rule toggle tiles. */
export const HOUSE_RULE_ASSETS = { friendlyRobber: `${ASSET_ROOT}/icon_robber.svg`, balancedDice: `${ASSET_ROOT}/dice_5.svg`, hideBank: `${ASSET_ROOT}/bank.svg` } as const;
