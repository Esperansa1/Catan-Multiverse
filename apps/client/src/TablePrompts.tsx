import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { amount, sumHand, type Hand } from '@hex/rules';
import { COPY, cardAsset, cardLabel } from './constants';
import type { VisibleGame } from './types';

const KNIGHT_COPY = { title: 'Play Knight', question: 'Play Knight and move the robber?', confirm: 'Play Knight', cancel: 'Cancel' } as const;

/** Several players have a building on the robber's hex: pick whom to rob. */
export function RobberVictims({ players, rob, cancel }: { players: VisibleGame['players']; rob: (id: string) => void; cancel: () => void }) {
  return <div className="phase-popover robber-victims" role="dialog" aria-label="Choose a player to rob">
    <p>Choose a player to rob</p>
    <div className="robber-victim-list">{players.map(player =>
      <button key={player.id} className="btn-secondary" aria-label={`Rob ${player.name}`}
        onClick={() => rob(player.id)}>
        <span className="player-avatar" style={{ '--player-color': player.color } as CSSProperties}>{player.name[0]?.toUpperCase()}</span>
        {player.name}<small>{player.resourceCount} {player.resourceCount === 1 ? 'card' : 'cards'}</small></button>)}</div>
    <button className="text-link" onClick={cancel}>Pick another hex</button>
  </div>;
}

export function DiscardPrompt({ cardTypes, staged, owed, keep, confirm }: {
  cardTypes: VisibleGame['cardTypes']; staged: Hand; owed?: number; keep: (card: string) => void; confirm: () => void;
}) {
  return <div className="phase-popover discard-controls" role="dialog" aria-label="Discard cards">
    <p><strong>{COPY.discardCards} ({sumHand(staged)}/{owed})</strong></p>
    <p className="discard-hint">Click cards in your hand to choose them. Click a chosen card to put it back.</p>
    <div className="discard-staged">{cardTypes.filter(card => amount(staged, card.id) > 0).map(card =>
      <button key={card.id} className="resource" aria-label={`Keep ${cardLabel(card.id)}`}
        onClick={() => keep(card.id)}>
        <img src={cardAsset(card.id)} alt=""/><strong>{amount(staged, card.id)}</strong></button>)}</div>
    <button className="btn-primary discard-confirm" aria-label="Confirm discard" disabled={sumHand(staged) !== owed}
      onClick={confirm}><Check/></button>
  </div>;
}

/** Asks before a Knight is played. `at` is the viewport spot (card centre, card top) it hangs above. */
export function KnightConfirm({ at, play, cancel }: { at: { x: number; top: number }; play: () => void; cancel: () => void }) {
  return <div className="phase-popover knight-confirm" role="dialog" aria-label={KNIGHT_COPY.title}
    style={{ '--anchor-x': `${at.x}px`, '--anchor-top': `${at.top}px` } as CSSProperties}>
    <p>{KNIGHT_COPY.question}</p>
    <div className="knight-confirm-actions">
      <button className="btn-primary" autoFocus onClick={play}>{KNIGHT_COPY.confirm}</button>
      <button className="btn-secondary" onClick={cancel}>{KNIGHT_COPY.cancel}</button>
    </div>
  </div>;
}
