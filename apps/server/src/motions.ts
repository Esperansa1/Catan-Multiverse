import { Action, GameState, amount, baseModule } from '@hex/rules';

/** Cards flying to a player, for the client to animate. No `resource`: the card stays face down. */
export interface ResourceMotion {
  toPlayer: string;
  resource?: string;
  count: number;
  sourceHex?: string;
  sourcePlayer?: string;
}

/** Which cards each player gained by an action, and where they came from. `tradePartner` is whoever the actor traded with. */
export function resourceMotions(before: GameState, after: GameState, action: Action, actorId: string, tradePartner?: string): ResourceMotion[] {
  const cardIds = Object.keys(after.bank);
  const handBefore = new Map(before.players.map(player => [player.id, player.hand]));
  /** Cards gained that no motion shows yet. */
  const remaining = new Map(after.players.map(player => {
    const previous = handBefore.get(player.id)!;
    return [player.id, Object.fromEntries(cardIds.map(card =>
      [card, Math.max(0, amount(player.hand, card) - amount(previous, card))])) as Record<string, number>] as const;
  }));
  const motions: ResourceMotion[] = [];
  const add = (toPlayer: string, resource: string, requested: number, sourceHex?: string) => {
    const budget = remaining.get(toPlayer);
    if (!budget) return;
    const count = Math.min(requested, budget[resource] ?? 0);
    if (count <= 0) return;
    budget[resource] = (budget[resource] ?? 0) - count;
    motions.push({ toPlayer, resource, count, sourceHex });
  };
  if (action.type === 'roll' || action.type === 'placeSettlement') {
    const hexes = action.type === 'roll'
      ? Object.values(after.board.hexes).filter(hex =>
        hex.number === baseModule.rollTotal(after, after.dice ?? []) && hex.id !== after.board.robber)
      : after.board.vertices[action.vertex]?.hexes.map(id => after.board.hexes[id]!) ?? [];
    for (const hex of hexes) {
      if (!cardIds.includes(hex.terrain)) continue;
      const resource = hex.terrain;
      for (const vertex of action.type === 'placeSettlement' ? [action.vertex] : hex.vertices) {
        const player = after.players.find(candidate =>
          candidate.settlements.includes(vertex) || candidate.cities.includes(vertex));
        if (!player) continue;
        add(player.id, resource, player.cities.includes(vertex) ? 2 : 1, hex.id);
      }
    }
  }
  if (action.type === 'moveRobber' && action.victim) {
    const resource = cardIds.find(candidate => remaining.get(actorId)?.[candidate]);
    if (resource) {
      remaining.get(actorId)![resource]!--;
      motions.push({ toPlayer: actorId, sourcePlayer: action.victim, count: 1 });
    }
  }
  // Cards taken from other players (monopolies, steals) fly from each victim. Only a card the action
  // names publicly (the monopoly resource) is shown; any other taken card stays face down.
  const named = action.type === 'playDevelopment' ? action.resource
    : action.type === 'extension' ? (action.payload as { resource?: unknown } | undefined)?.resource : undefined;
  if (!tradePartner) for (const [playerId, budget] of remaining) for (const resource of cardIds) {
    for (const victim of after.players) {
      if (victim.id === playerId || !budget[resource]) continue;
      const lost = amount(handBefore.get(victim.id)!, resource) - amount(victim.hand, resource);
      const count = Math.min(lost, budget[resource]!);
      if (count <= 0) continue;
      budget[resource]! -= count;
      motions.push({ toPlayer: playerId, resource: resource === named ? resource : undefined, count, sourcePlayer: victim.id });
    }
  }
  for (const [playerId, budget] of remaining) for (const resource of cardIds) {
    const count = budget[resource]!;
    if (count > 0) motions.push({ toPlayer: playerId, resource, count,
      sourcePlayer: tradePartner && (playerId === actorId ? tradePartner : actorId) });
  }
  return motions;
}
