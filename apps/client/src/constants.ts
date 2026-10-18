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
export const RESOURCE_ASSETS = { brick: '/card_brick.svg', lumber: '/card_lumber.svg', wool: '/card_sheep.svg', grain: '/card_grain.svg', ore: '/card_ore.svg' } as const;
export const BUILD_ASSETS = { road: '/road_gold.svg', settlement: '/settlement_gold.svg', city: '/city_gold.svg' } as const;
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
