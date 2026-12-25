import { useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Minus, X } from 'lucide-react';
import { GAME_RULES, amount, emptyHand, hasCards, sumHand, type Hand } from '@hex/rules';
import { GAME_ART, bankHas, cardAsset, cardLabel } from './constants';
import type { MenuItem } from './actions';
import type { Snapshot, VisibleGame, SelfPlayer } from './types';

type Self = SelfPlayer | undefined;
export interface TradeDraft { give: Hand; receive: Hand; receiveAny: boolean }

interface PanelProps {
  game: VisibleGame; self: Self; isTurn: boolean; draft: TradeDraft; setDraft: (update: (draft: TradeDraft) => TradeDraft) => void;
  close: () => void; act: (action: object) => void;
  /** Trades an expansion adds, such as gold, and how to make one. */
  extras: MenuItem[]; take: (item: MenuItem) => void;
}

export function TradePanel({ game, self, isTurn, draft, setDraft, close, act, extras, take }: PanelProps) {
  const { give, receive, receiveAny } = draft;
  const cards = game.cardTypes.map(card => card.id);
  const tradable = game.cardTypes.filter(card => card.kind !== 'token').map(card => card.id);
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
  const reset = () => setDraft(() => ({ give: emptyHand(game.expansions), receive: emptyHand(game.expansions), receiveAny: false }));
  const submit = (target: 'bank' | 'players') => {
    if (!canOffer || (target === 'bank' && !bankTrade)) return;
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
  return <div className="trade-panel" role="dialog" aria-label="Trade">
    <div className="trade-panel-head"><strong>Trade</strong><button className="icon-button" aria-label="Close trade" onClick={close}><X/></button></div>
    <div className="trade-card-row" aria-label="You give">
      <span className="trade-direction" title="You give"><ArrowDown/></span>
      {cards.map(card => <div className="trade-card-control" key={card}>
        <button aria-label={`Give ${cardLabel(card)}`} disabled={!amount(self?.hand ?? {}, card) || amount(give, card) >= amount(self?.hand ?? {}, card)}
          onClick={() => bump('give', card, 1)}>
          <img src={cardAsset(card)} alt=""/>{amount(give, card) > 0 && <strong>{amount(give, card)}</strong>}
        </button>
        {amount(give, card) > 0 && <button className="trade-decrement" aria-label={`Remove ${cardLabel(card)} from offer`}
          onClick={() => bump('give', card, -1)}><Minus/></button>}
      </div>)}
      <span className="trade-row-end"><img src={GAME_ART.bank} alt="Bank"/></span>
    </div>
    <div className="trade-card-row" aria-label="You receive">
      <span className="trade-direction" title="You receive"><ArrowUp/></span>
      {cards.map(card => <div className="trade-card-control" key={card}>
        <button aria-label={`Receive ${cardLabel(card)}`} disabled={receiveAny} onClick={() => bump('receive', card, 1)}>
          <img src={cardAsset(card)} alt=""/>{amount(receive, card) > 0 && <strong>{amount(receive, card)}</strong>}
        </button>
        {amount(receive, card) > 0 && <button className="trade-decrement" aria-label={`Remove ${cardLabel(card)} from request`}
          onClick={() => bump('receive', card, -1)}><Minus/></button>}
      </div>)}
      <button className={`trade-wildcard ${receiveAny ? 'active' : ''}`} aria-label="Request any resource"
        onClick={() => setDraft(d => ({ ...d, receiveAny: !d.receiveAny, receive: emptyHand(game.expansions) }))}>
        <img src={GAME_ART.wildcard} alt=""/>
      </button>
    </div>
    <div className="bank-rates" aria-label="Your bank trade ratios">
      <strong>Bank rates</strong>
      {tradable.map(card => <div key={card} title={`${cardLabel(card)} trades at ${bankRates[card]} to 1`}>
        <img src={cardAsset(card)} alt=""/><span>{bankRates[card]}:1</span>
      </div>)}
    </div>
    {[...new Set(extras.map(item => item.label))].map(text => <div key={text} className="trade-extra" role="group" aria-label={text}>
      <span>{extras.find(item => item.label === text)!.icon}{text}</span>
      {extras.filter(item => item.label === text).map(item => { const card = String(item.chosen?.give ?? item.chosen?.resource);
        return <button key={card} aria-label={`${text} ${cardLabel(card)}`} title={`${text} ${cardLabel(card)}`} onClick={() => take(item)}><img src={cardAsset(card)} alt=""/></button>; })}
    </div>)}
    <div className="trade-panel-actions">
      <button className="btn-secondary trade-clear" onClick={reset}>Clear</button>
      <button className="btn-secondary bank-submit" disabled={!bankTrade || !canOffer} onClick={() => submit('bank')}
        title={bankTrade ? undefined : 'Give one resource at its bank rate (see Bank rates) and ask for a different one, e.g. 4 Brick for 1 Ore'}>Trade with bank</button>
      <button className="btn-primary" disabled={!canOffer} onClick={() => submit('players')}>Offer to everyone</button>
    </div>
  </div>;
}

interface OfferProps { snapshot: Snapshot; game: VisibleGame; self: Self; act: (action: object) => void }

export function TradeOffer({ snapshot, game, self, act }: OfferProps) {
  const offer = game.offers[0];
  const [collapsed, setCollapsed] = useState(false);
  const [lastOffer, setLastOffer] = useState(offer?.id);
  const [payment, setPayment] = useState('brick');
  if (offer?.id !== lastOffer) { setLastOffer(offer?.id); setCollapsed(false); }
  if (!offer) return null;
  const opponents = game.players.filter(player => player.id !== snapshot.viewerId);
  const cards = game.cardTypes.map(card => card.id);
  const list = (hand: Hand) => cards.filter(card => amount(hand, card)).map(card => `${amount(hand, card)} ${cardLabel(card)}`).join(', ');
  const response = offer.responses[snapshot.viewerId];
  return <aside className={`trade-notification ${collapsed ? 'collapsed' : ''}`} aria-label="Trade offer" role="status">
    <div className="trade-notification-heading">
      <div className="trade-notification-players" aria-label="Players in this trade">
        {(offer.from === snapshot.viewerId ? opponents : game.players.filter(player => player.id === offer.from)).map(player => {
          const reply = offer.responses[player.id];
          return reply?.status === 'accepted' && offer.from === snapshot.viewerId
            ? <button key={player.id} className="trade-response-accepted" title={`Accept ${player.name}'s trade`}
              aria-label={`Accept trade with ${player.name}`}
              onClick={() => act({ type: 'acceptTrade', offerId: offer.id, partnerId: player.id })}><Check/></button>
            : <span key={player.id} className={`trade-response-avatar ${reply?.status === 'rejected' ? 'rejected' : ''}`}
              title={`${player.name}: ${reply?.status ?? 'pending'}`} style={{ '--player-color': player.color } as CSSProperties}>
              {reply?.status === 'rejected' ? <X/> : player.name[0]?.toUpperCase()}
            </span>;
        })}
      </div>
      <button className="icon-button trade-collapse" aria-label={collapsed ? 'Expand trade offer' : 'Minimize trade offer'}
        aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>
        {collapsed ? <ChevronDown/> : <ChevronUp/>}</button>
    </div>
    {!collapsed && <><div className="trade-summary">
      <span>{list(offer.give)}</span><b>for</b>
      <span>{offer.receiveAny ? 'any resource' : list(offer.receive)}</span>
    </div>
    {offer.from === snapshot.viewerId ? <div className="trade-response-actions">
      <button className="btn-secondary trade-cancel" aria-label="Cancel trade offer"
        onClick={() => act({ type: 'cancelTrade', offerId: offer.id })}>Cancel offer</button>
    </div> : <div className="trade-response-actions">
      {offer.receiveAny && <select aria-label="Pay with resource" value={payment} onChange={event => setPayment(event.target.value)}>
        {game.cardTypes.filter(card => card.kind === 'resource').map(card =>
          <option key={card.id} value={card.id} disabled={!amount(self?.hand ?? {}, card.id)}>{cardLabel(card.id)}</option>)}
      </select>}
      <button className={`btn-secondary ${response?.status === 'accepted' ? 'chosen' : ''}`}
        disabled={offer.receiveAny ? !amount(self?.hand ?? {}, payment) : !hasCards(self?.hand ?? {}, offer.receive)}
        onClick={() => act({ type: 'respondTrade', offerId: offer.id, accept: true, resource: offer.receiveAny ? payment : undefined })}>Accept</button>
      <button className={`btn-secondary ${response?.status === 'rejected' ? 'chosen' : ''}`}
        onClick={() => act({ type: 'respondTrade', offerId: offer.id, accept: false })}>Reject</button>
    </div>}</>}
  </aside>;
}
