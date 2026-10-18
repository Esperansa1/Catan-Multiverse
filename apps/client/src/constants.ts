import { COST, Hand, RESOURCES, Terrain } from '@hex/rules';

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
export const GAME_ART = {
  robber: `${COLONIST_ASSET_ROOT}/icon_robber.svg`,
  developmentBack: `${COLONIST_ASSET_ROOT}/card_devcardback.svg`,
  resourceBack: `${COLONIST_ASSET_ROOT}/card_rescardback.svg`,
  bank: `${COLONIST_ASSET_ROOT}/bank.svg`,
  trade: `${COLONIST_ASSET_ROOT}/icon_trade.svg`,
  endTurn: `${COLONIST_ASSET_ROOT}/icon_pass_turn.svg`
} as const;
export const DICE_ASSETS = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map(value => [value, `${COLONIST_ASSET_ROOT}/dice_${value}.svg`])
) as Record<number, string>;
export const TERRAIN_ASSETS: Record<Terrain, string | null> = {
  brick: '/terrain_brick.png', lumber: '/terrain_lumber.png', wool: '/terrain_wool.png',
  grain: '/terrain_grain.png', ore: '/terrain_ore.png', desert: '/terrain_desert.png',
  sea: null, gold: null
};
export const costLabel = (cost: Hand) => RESOURCES.filter(r => cost[r]).map(r => `${cost[r] > 1 ? `${cost[r]} ` : ''}${RESOURCE_LABELS[r].toLowerCase()}`).join(' · ');
export const BUILD_COST_LABELS = { road: costLabel(COST.road), settlement: costLabel(COST.settlement), city: costLabel(COST.city) };
export const TERRAIN = {
  brick: { label: 'Hills', color: '#b46d55' }, lumber: { label: 'Forest', color: '#598673' },
  wool: { label: 'Pasture', color: '#a4b77e' }, grain: { label: 'Fields', color: '#d7b867' },
  ore: { label: 'Mountains', color: '#8b9699' }, desert: { label: 'Desert', color: '#d9c49a' },
  sea: { label: 'Sea', color: '#709eaa' }, gold: { label: 'Gold', color: '#d9aa55' }
} as const;
