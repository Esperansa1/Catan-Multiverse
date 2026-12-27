import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { amount, sumHand, type Hand } from '@hex/rules';
import { COPY, cardAsset, cardLabel } from './constants';
import type { VisibleGame } from './types';

const KNIGHT_COPY = { title: 'Play Knight', question: 'Play Knight and move the robber?', confirm: 'Play Knight', cancel: 'Cancel' } as const;

/** The players that can be robbed are chosen on their islets; this says so. Around the 3D table they are chosen at their places, and the sign says it. */
export function RobberVictims({ tabletop, cancel }: { tabletop: boolean; cancel: () => void }) {
  return <div className={tabletop ? undefined : 'phase-popover robber-victims'} role="status">
    <p className={tabletop ? 'sr-only' : undefined}>Click a glowing {tabletop ? 'place' : 'islet'} to rob</p>
    <button className="btn-secondary" onClick={cancel}>Pick another hex</button>
  </div>;
}

export function DiscardPrompt({ cardTypes, staged, owed, keep, confirm }: {
  cardTypes: VisibleGame['cardTypes']; staged: Hand; owed?: number; keep: (card: string) => void; confirm: () => void;
}) {
  return <div className="phase-popover discard-controls" role="dialog" aria-label="Discard cards">
    <p><strong>{COPY.discardCards} ({sumHand(staged)}/{owed})</strong><small>Click cards in your hand. Click one here to put it back.</small></p>
    <div className="discard-staged">{cardTypes.filter(card => amount(staged, card.id) > 0).map(card =>
      <button key={card.id} className="resource" aria-label={`Keep ${cardLabel(card.id)}`}
        onClick={() => keep(card.id)}>
        <img src={cardAsset(card.id)} alt=""/><strong>{amount(staged, card.id)}</strong></button>)}</div>
    <button className="btn-primary" aria-label="Confirm discard" disabled={sumHand(staged) !== owed}
      onClick={confirm}><Check/>Discard</button>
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
