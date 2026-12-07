import { registerScenarioRules } from './module.js';

// Only hexes with a number disc may be settled, and only they may hold the robber.
registerScenarioRules('forgottenTribe', {
  vertexAllowed: (s, vertex) => s.board.vertices[vertex]!.hexes.some(id => s.board.hexes[id]!.number !== null),
  robberHexAllowed: (s, hex) => s.board.hexes[hex]!.number !== null
});
