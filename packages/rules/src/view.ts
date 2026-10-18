import { GameState } from './model.js';
import { legalCityVertices, legalRoadEdges, legalSettlementVertices, roadLength } from './engine.js';
import { configuredModules } from './extensions.js';

export function playerView(s: GameState, viewerId: string) {
  return {
    ...s,
    deck: undefined,
    developmentRemaining: s.deck.length,
    roadLengths: Object.fromEntries(s.players.map(p => [p.id, roadLength(s, p)])),
    moduleState: Object.fromEntries(configuredModules(s.expansions, s.scenarioId).map(module => [module.id, module.projectState(s, viewerId)])),
    players: s.players.map(p => p.id === viewerId ? { ...p } : {
      ...p, hand: undefined, development: undefined, newDevelopment: undefined,
      victoryPoints: s.phase === 'finished' ? p.victoryPoints : p.victoryPoints - p.development.filter(d => d === 'victoryPoint').length,
      resourceCount: Object.values(p.hand).reduce((a, b) => a + b, 0), developmentCount: p.development.length
    }),
    offers: s.offers.map(offer => ({ ...offer, responses: Object.fromEntries(
      Object.entries(offer.responses).map(([playerId, response]) => [playerId,
        playerId === viewerId || offer.from === viewerId ? response : { status: response.status }])
    ) })),
    legal: {
      settlements: legalSettlementVertices(s, viewerId),
      roads: legalRoadEdges(s, viewerId),
      cities: legalCityVertices(s, viewerId)
    }
  };
}
