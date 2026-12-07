import { COST, amount } from '@hex/rules';
import { BUILD_ASSETS, GAME_ART, cardAsset, cardLabel } from './constants';
import type { PendingPlacement, VisibleGame, SelfPlayer } from './types';

interface Props {
  pending: PendingPlacement; game: VisibleGame; self?: SelfPlayer;
  allowed: boolean; confirm: () => void;
}

export function PlacementMenu({ pending, game, self, allowed, confirm }: Props) {
  const cost = pending.kind !== 'robber' && !game.phase.startsWith('setup') ? COST[pending.kind] : null;
  const costCards = cost ? Object.keys(cost).filter(card => amount(cost, card) > 0) : [];
  const missing = cost ? costCards.filter(card => amount(self?.hand ?? {}, card) < amount(cost, card)) : [];
  const halfWidth = cost ? Math.max(35, costCards.length * 23) : 35;
  return <div className="placement-menu" role="dialog" aria-label={`Place ${pending.kind}`}
    style={{ left: Math.max(halfWidth, Math.min(window.innerWidth - halfWidth, pending.x)),
      top: Math.max(cost ? 145 : 75, Math.min(window.innerHeight - 65, pending.y - 12)) }}>
    {cost && <div className="placement-cost">
      {costCards.map(card => <div key={card} className={missing.includes(card) ? 'missing' : ''}>
        <img src={cardAsset(card)} alt={cardLabel(card)}/>
        <strong>{amount(cost, card)}</strong>
      </div>)}
    </div>}
    <button className="placement-confirm" disabled={!allowed}
      aria-label={`Confirm ${pending.kind}`} onClick={confirm}>
      <img src={pending.kind === 'robber' ? GAME_ART.robber : BUILD_ASSETS[pending.kind]} alt=""/>
    </button>
    {missing.length > 0 && <span className="sr-only">Need {missing.map(cardLabel).join(', ')}</span>}
  </div>;
}
