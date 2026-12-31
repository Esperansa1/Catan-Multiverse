import type { CSSProperties } from 'react';
import { Minus, X } from 'lucide-react';
import { GAME_RULES, amount, emptyHand, hasCards, sumHand, type Hand } from '@hex/rules';
import { GAME_ART, bankHas, cardAsset, cardLabel } from './constants';
import type { MenuItem } from './actions';
import type { VisibleGame, SelfPlayer } from './types';

export interface TradeDraft { give: Hand; receive: Hand; receiveAny: boolean }

interface PanelProps {
  game: VisibleGame; self?: SelfPlayer; isTurn: boolean; draft: TradeDraft; setDraft: (update: (draft: TradeDraft) => TradeDraft) => void;
  close: () => void; act: (action: object) => void;
  /** Trades an expansion adds, such as gold, and how to make one. */
  extras: MenuItem[]; take: (item: MenuItem) => void;
}

export function TradePanel({ game, self, isTurn, draft, setDraft, close, act, extras, take }: PanelProps) {
  const { give, receive, receiveAny } = draft;
  const cards = game.cardTypes.map(card => card.id);
  const bankRates = game.bankRates;
  const bankTrade = (() => {
    if (!self || receiveAny) return null;
    const offered = cards.filter(card => amount(give, card));
    const requested = cards.filter(card => amount(receive, card));
    if (offered.length !== 1 || requested.length !== 1) return null;
    const from = offered[0]!, to = requested[0]!;
    const rate = bankRates[from], count = amount(receive, to);
    // Each bank trade swaps one card, so 8 for 2 at 4:1 is sent as two trades.
    return rate && from !== to && amount(give, from) === rate * count && bankHas(game, to, count)
      ? { give: from, receive: to, rate, count } : null;
  })();
  const canOffer = isTurn && sumHand(give) > 0 && hasCards(self?.hand ?? {}, give) && (receiveAny || sumHand(receive) > 0);
  const full = game.offers.length >= GAME_RULES.maxOpenOffers;
  const other = { give: receive, receive: give };
  const reset = () => setDraft(() => ({ give: emptyHand(game.expansions), receive: emptyHand(game.expansions), receiveAny: false }));
  const submit = (target: 'bank' | 'players') => {
    if (!canOffer || (target === 'bank' ? !bankTrade : full)) return;
    if (target === 'bank' && bankTrade) {
      const { count, ...trade } = bankTrade;
      for (let i = 0; i < count; i++) act({ type: 'bankTrade', ...trade });
    }
    else act({ type: 'offerTrade', give, receive, receiveAny });
    close();
    reset();
  };
  const bump = (side: 'give' | 'receive', card: string, by: number) =>
    setDraft(d => ({ ...d, [side]: { ...d[side], [card]: Math.max(0, amount(d[side], card) + by) } }));
  const cardOf = (side: 'give' | 'receive', card: string) => {
    const count = amount(draft[side], card), name = cardLabel(card), giving = side === 'give';
    return <div className="tray-card" key={card}>
      <button className={count ? 'chosen' : ''} aria-label={`${giving ? 'Give' : 'Receive'} ${name}`} title={amount(other[side], card) ? `You cannot trade ${name} for ${name}` : name}
        disabled={amount(other[side], card) > 0 || (giving ? count >= amount(self?.hand ?? {}, card) : receiveAny)} onClick={() => bump(side, card, 1)}>
        <img src={cardAsset(card)} alt=""/>{count > 0 && <strong>{count}</strong>}
      </button>
      {count > 0 && <button className="tray-minus" aria-label={`Remove ${name} from ${giving ? 'offer' : 'request'}`} onClick={() => bump(side, card, -1)}><Minus/></button>}
      {giving && bankRates[card] && <small title={`The bank takes ${bankRates[card]} ${name} for one other card`}>{bankRates[card]}:1</small>}
    </div>;
  };
  return <div className="trade-spot"><div className="trade-tray" role="dialog" aria-label="Trade" style={{ '--cards': cards.length + 1 } as CSSProperties}>
    {extras.length > 0 && <div className="trade-extras">{[...new Set(extras.map(item => item.label))].map(text => <div key={text} className="trade-extra" role="group" aria-label={text}>
      <span>{extras.find(item => item.label === text)!.icon}{text}</span>
      {extras.filter(item => item.label === text).map(item => { const card = String(item.chosen?.give ?? item.chosen?.resource);
        return <button key={card} aria-label={`${text} ${cardLabel(card)}`} title={`${text} ${cardLabel(card)}`} onClick={() => take(item)}><img src={cardAsset(card)} alt=""/></button>; })}
    </div>)}</div>}
    <div className="tray-row">
      <div className="tray-side" role="group" aria-label="You give"><span>You give</span>{cards.map(card => cardOf('give', card))}</div>
      <div className="tray-side" role="group" aria-label="You get"><span>You get</span>{cards.map(card => cardOf('receive', card))}
        <div className="tray-card"><button className={receiveAny ? 'chosen' : ''} aria-label="Request any resource" title="Any resource" aria-pressed={receiveAny}
          onClick={() => setDraft(d => ({ ...d, receiveAny: !d.receiveAny, receive: emptyHand(game.expansions) }))}>
          <img src={GAME_ART.wildcard} alt=""/></button></div>
      </div>
      <div className="tray-actions">
        <button className="btn-secondary" onClick={reset}>Clear</button>
        <button className="btn-secondary tray-close" aria-label="Close trade" onClick={close}><X/></button>
        <button className="btn-secondary" disabled={!bankTrade || !canOffer} onClick={() => submit('bank')}
          title={bankTrade ? undefined : 'Give one kind of card at the rate shown under it and ask for a different one, e.g. 4 Brick for 1 Ore'}>Trade with bank</button>
        <button className="btn-primary" disabled={!canOffer || full} onClick={() => submit('players')}
          title={full ? `You have ${GAME_RULES.maxOpenOffers} open offers. Cancel one to make another` : undefined}>Offer to everyone</button>
      </div>
    </div>
  </div></div>;
}
