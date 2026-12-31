import { useLayoutEffect, useRef } from 'react';
import { COST, amount } from '@hex/rules';
import { BUILD_ASSETS, cardAsset, cardLabel } from './constants';
import { robberArt } from './skins';
import type { PendingPlacement, VisibleGame, SelfPlayer } from './types';

/** Keeps the choice menu on screen near the window edges. */
const MENU_EDGE = 8, MENU_GAP = 12;

interface Props {
  pending: PendingPlacement; game: VisibleGame; self?: SelfPlayer;
  allowed: boolean; confirm: () => void;
}

export function PlacementMenu({ pending, game, self, allowed, confirm }: Props) {
  if (pending.choices) return <ChoiceMenu pending={pending} self={self}/>;
  const free = pending.kind === 'road' && game.freeRoads > 0;
  const cost = pending.kind !== 'robber' && !free && !game.phase.startsWith('setup') ? COST[pending.kind] : null;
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
      <img src={pending.kind === 'robber' ? robberArt(game) : BUILD_ASSETS[pending.kind]} alt=""/>
    </button>
    {missing.length > 0 && <span className="sr-only">Need {missing.map(cardLabel).join(', ')}</span>}
  </div>;
}

/** Everything the clicked piece or spot can do. Options that are not open now stay listed, greyed out, with their cost or the reason. */
function ChoiceMenu({ pending, self }: { pending: PendingPlacement; self?: SelfPlayer }) {
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = menu.current!; const { width, height } = element.getBoundingClientRect();
    const above = pending.y - height - MENU_GAP;
    element.style.left = `${Math.max(MENU_EDGE, Math.min(window.innerWidth - width - MENU_EDGE, pending.x - width / 2))}px`;
    element.style.top = `${above >= MENU_EDGE ? above : Math.min(window.innerHeight - height - MENU_EDGE, (pending.bottom ?? pending.y) + MENU_GAP)}px`;
  }, [pending]);
  const choices = pending.choices!;
  return <div ref={menu} className="placement-menu choice-menu" role="dialog" aria-label="Choose an action" data-count={choices.length}>
    {choices.map(choice => <button key={choice.id} disabled={!choice.allowed} aria-label={choice.label} onClick={choice.confirm}>
      <span className="choice-icon">{typeof choice.icon === 'string' ? <img src={choice.icon} alt=""/> : choice.icon}</span>
      <span>{choice.label}</span>
      {choice.note ? <small>{choice.note}</small> : choice.cost && <span className="choice-cost">{Object.entries(choice.cost).flatMap(([card, n]) => Array.from({ length: n }, (_, i) =>
        <img key={`${card}${i}`} className={amount(self?.hand ?? {}, card) > i ? '' : 'missing'} src={cardAsset(card)} alt={cardLabel(card)}/>))}</span>}
    </button>)}
  </div>;
}
