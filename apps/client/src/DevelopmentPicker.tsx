import { X } from 'lucide-react';
import { amount } from '@hex/rules';
import { cardAsset, cardLabel } from './constants';
import type { VisibleGame } from './types';

export type DevelopmentChoice = 'monopoly' | 'yearPlenty';
const PICK_COUNT: Record<DevelopmentChoice, number> = { monopoly: 1, yearPlenty: 2 };
const PICK_TITLE: Record<DevelopmentChoice, string> = {
  monopoly: 'Monopoly · choose a resource', yearPlenty: 'Year of Plenty · choose two resources'
};
interface Props {
  game: VisibleGame; choice: DevelopmentChoice; picks: string[]; setPicks: (update: (current: string[]) => string[]) => void;
  close: () => void; play: () => void;
}
export const developmentReady = (choice: DevelopmentChoice, picks: string[]) => picks.length === PICK_COUNT[choice];

export function DevelopmentPicker({ game, choice, picks, setPicks, close, play }: Props) {
  const resources = game.cardTypes.filter(card => card.kind === 'resource').map(card => card.id);
  return <div className="trade-panel development-picker" role="dialog" aria-label={PICK_TITLE[choice]}>
    <div className="trade-panel-head"><strong>{PICK_TITLE[choice]}</strong>
      <button className="icon-button" aria-label="Close development choice" onClick={close}><X/></button></div>
    <div className="development-picker-body">
      <div className="development-picker-resources">{resources.map(resource => {
        const chosen = picks.filter(item => item === resource).length;
        const available = choice === 'monopoly' || amount(game.bank, resource) > chosen;
        return <button key={resource} className={chosen ? 'chosen' : ''} aria-label={`Choose ${cardLabel(resource)}`}
          disabled={!available || (choice === 'yearPlenty' && picks.length >= PICK_COUNT.yearPlenty)}
          onClick={() => setPicks(current => choice === 'monopoly' ? [resource] : [...current, resource])}>
          <img src={cardAsset(resource)} alt=""/>
          {choice === 'yearPlenty' && <span>{amount(game.bank, resource)} in bank</span>}
        </button>;
      })}</div>
      <div className="development-picker-selection" aria-label="Selected resources">
        {Array.from({ length: PICK_COUNT[choice] }, (_, index) =>
          picks[index] ? <button key={index} aria-label={`Remove ${cardLabel(picks[index]!)}`}
            onClick={() => setPicks(current => current.filter((_, selected) => selected !== index))}>
            <img src={cardAsset(picks[index]!)} alt={cardLabel(picks[index]!)}/>
          </button> : <span key={index} aria-hidden="true">?</span>)}
      </div>
    </div>
    <div className="trade-panel-actions"><button className="btn-primary" disabled={!developmentReady(choice, picks)} onClick={play}>Play card</button></div>
  </div>;
}
