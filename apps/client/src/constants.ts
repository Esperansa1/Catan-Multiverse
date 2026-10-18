import { COST, Development, Hand, RESOURCES, Terrain } from '@hex/rules';

export const COPY = {
  title: 'Hex Harbor', subtitle: 'An island of possibilities',
  create: 'Create a private table', join: 'Join a table',
  ready: 'Ready to sail', waiting: 'Waiting for the crew',
  setupSettlement: 'Place a settlement', setupRoad: 'Place a road', roll: 'Roll the dice',
  discard: 'Discard half your cards', robber: 'Move the robber', action: 'Trade and build', finished: 'Game over'
} as const;
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.hostname}:2567`;
export const RESOURCE_LABELS = { brick: 'Brick', lumber: 'Lumber', wool: 'Wool', grain: 'Grain', ore: 'Ore' } as const;
const COLONIST_ASSET_ROOT = '/colonist';
export const RESOURCE_ASSETS = {
  brick: `${COLONIST_ASSET_ROOT}/card_brick.svg`,
  lumber: `${COLONIST_ASSET_ROOT}/card_lumber.svg`,
  wool: `${COLONIST_ASSET_ROOT}/card_wool.svg`,
  grain: `${COLONIST_ASSET_ROOT}/card_grain.svg`,
  ore: `${COLONIST_ASSET_ROOT}/card_ore.svg`
} as const;
export const BUILD_ASSETS = {
  road: `${COLONIST_ASSET_ROOT}/road_gold.svg`,
  settlement: `${COLONIST_ASSET_ROOT}/settlement_gold.svg`,
  city: `${COLONIST_ASSET_ROOT}/city_gold.svg`
} as const;
export const PLAYER_PIECE_ASSETS = [
  { road: `${COLONIST_ASSET_ROOT}/road_red.svg`, settlement: `${COLONIST_ASSET_ROOT}/settlement_red.svg`, city: `${COLONIST_ASSET_ROOT}/city_red.svg` },
  { road: `${COLONIST_ASSET_ROOT}/road_green.svg`, settlement: `${COLONIST_ASSET_ROOT}/settlement_green.svg`, city: `${COLONIST_ASSET_ROOT}/city_gold.svg` },
  { road: `${COLONIST_ASSET_ROOT}/road_orange.svg`, settlement: `${COLONIST_ASSET_ROOT}/settlement_orange.svg`, city: `${COLONIST_ASSET_ROOT}/city_orange.svg` },
  { road: `${COLONIST_ASSET_ROOT}/road_blue.svg`, settlement: `${COLONIST_ASSET_ROOT}/settlement_blue.svg`, city: `${COLONIST_ASSET_ROOT}/city_gold.svg` }
] as const;
export const PORT_ASSETS = {
  any: `${COLONIST_ASSET_ROOT}/port.svg`,
  brick: `${COLONIST_ASSET_ROOT}/port_brick.svg`, lumber: `${COLONIST_ASSET_ROOT}/port_lumber.svg`,
  wool: `${COLONIST_ASSET_ROOT}/port_wool.svg`, grain: `${COLONIST_ASSET_ROOT}/port_grain.svg`,
  ore: `${COLONIST_ASSET_ROOT}/port_ore.svg`
} as const;
export const DEVELOPMENT_ASSETS: Record<Development, string> = {
  knight: `${COLONIST_ASSET_ROOT}/card_knight.svg`,
  roadBuilding: `${COLONIST_ASSET_ROOT}/card_roadbuilding.svg`,
  yearPlenty: `${COLONIST_ASSET_ROOT}/card_yearofplenty.svg`,
  monopoly: `${COLONIST_ASSET_ROOT}/card_monopoly.svg`,
  victoryPoint: `${COLONIST_ASSET_ROOT}/card_vp.svg`
};
export const GAME_ART = {
  robber: `${COLONIST_ASSET_ROOT}/icon_robber.svg`,
  developmentBack: `${COLONIST_ASSET_ROOT}/card_devcardback.svg`,
  resourceBack: `${COLONIST_ASSET_ROOT}/card_rescardback.svg`,
  bank: `${COLONIST_ASSET_ROOT}/bank.svg`,
  trade: `${COLONIST_ASSET_ROOT}/icon_trade.svg`,
  endTurn: `${COLONIST_ASSET_ROOT}/icon_pass_turn.svg`,
  settings: `${COLONIST_ASSET_ROOT}/icon_settings.svg`,
  wildcard: `${COLONIST_ASSET_ROOT}/icon_question_mark.svg`
} as const;
export const DICE_ASSETS = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map(value => [value, `${COLONIST_ASSET_ROOT}/dice_${value}.svg`])
) as Record<number, string>;
export const TERRAIN_ATLAS = {
  image: '/landing_page_map.png', sourceSize: 800, tileWidth: 142,
  centers: {
    brick: [329, 267], lumber: [537, 147], wool: [399, 147],
    grain: [184, 270], ore: [256, 147], desert: [399, 391]
  } as Partial<Record<Terrain, readonly [number, number]>>
} as const;
export const costLabel = (cost: Hand) => RESOURCES.filter(r => cost[r]).map(r => `${cost[r] > 1 ? `${cost[r]} ` : ''}${RESOURCE_LABELS[r].toLowerCase()}`).join(' · ');
export const BUILD_COST_LABELS = { road: costLabel(COST.road), settlement: costLabel(COST.settlement), city: costLabel(COST.city) };
export const TERRAIN = {
  brick: { label: 'Hills', color: '#b46d55' }, lumber: { label: 'Forest', color: '#598673' },
  wool: { label: 'Pasture', color: '#a4b77e' }, grain: { label: 'Fields', color: '#d7b867' },
  ore: { label: 'Mountains', color: '#8b9699' }, desert: { label: 'Desert', color: '#d9c49a' },
  sea: { label: 'Sea', color: '#709eaa' }, gold: { label: 'Gold', color: '#d9aa55' }
} as const;
