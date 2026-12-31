import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, Hourglass, X } from 'lucide-react';
import { amount, hasCards, type Hand } from '@hex/rules';
import { SEAT_PAINT } from './art';
import { GAME_ART, cardAsset, cardLabel } from './constants';
import type { Snapshot, VisibleGame, SelfPlayer } from './types';

interface Props { snapshot: Snapshot; game: VisibleGame; self?: SelfPlayer; act: (action: object) => void }
type OpenOffer = VisibleGame['offers'][number];

/** Pixels between a sign and its islet or another sign, and how far the tail stays from a corner. */
const GAP = 14, TAIL_MARGIN = 18;
/** Where a reply hangs on its islet (beside the flag) and where the bubble's tail points (the house), as parts of the islet's box. */
const REPLY_AT = { x: .58, y: .08 } as const, HOUSE_AT = { x: .28, y: .5 } as const;
/** The bubble may lie over this much of an islet before it goes beside its own one instead. */
const MAX_COVERED = .25;

interface Box { x: number; y: number; width: number; height: number }
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Puts every sign at its player's islet, kept on the board and clear of the other signs. */
function placeSigns(overlay: HTMLElement) {
  const { offsetLeft: left, offsetTop, offsetWidth, offsetHeight } = document.querySelector<HTMLElement>('.board-camera')!;
  const origin = overlay.getBoundingClientRect(), right = left + offsetWidth;
  const top = offsetTop + GAP, bottom = offsetTop + offsetHeight - GAP; // the tail needs room at the edge
  const boxOf = (element: Element): Box => { const { x, y, width, height } = element.getBoundingClientRect(); return { x: x - origin.x, y: y - origin.y, width, height }; };
  const islets = new Map([...document.querySelectorAll<SVGGElement>('.islet[data-player-hand]')].map(element => [element.dataset.playerHand!, boxOf(element)]));
  const speech = [...document.querySelectorAll('.islet-bubbles .bubble, .table-speech')].map(boxOf);
  overlay.style.setProperty('--board-room', `${bottom - top}px`);
  const signs = ([...overlay.children] as HTMLElement[]).map(element => ({ element, width: element.offsetWidth, height: element.offsetHeight }));
  const onBoard = ({ x, y, width, height }: Box): Box => ({ x: clamp(x, left, right - width), y: clamp(y, top, bottom - height), width, height });
  const placed: Box[] = [];
  for (const { element, width, height } of signs) {
    const islet = islets.get(element.dataset.at!);
    if (!islet) continue; // the 3D table is still loading
    element.toggleAttribute('data-adrift', !shared(islet, { x: left, y: offsetTop, width: offsetWidth, height: offsetHeight }));
    let box: Box;
    if ('reply' in element.dataset) {
      box = onBoard({ x: islet.x + Math.min(islet.width * REPLY_AT.x, islet.width - width), y: islet.y + islet.height * REPLY_AT.y, width, height });
      // Islets panned off the same edge would stack their signs on one spot.
      const free = (y: number) => onBoard({ ...box, y }).y === y && !placed.some(other => shared({ ...box, y }, other));
      box.y = [box.y, ...placed.flatMap(other => [other.y + other.height + GAP, other.y - height - GAP])].filter(free)
        .sort((a, b) => Math.abs(a - box.y) - Math.abs(b - box.y))[0] ?? box.y;
    } else {
      const middle = { x: islet.x + (islet.width - width) / 2, y: islet.y + (islet.height - height) / 2, width, height };
      const spots = [...islet.y - height - GAP >= top ? [{ side: 'above', ...middle, y: islet.y - height - GAP }] : [], { side: 'below', ...middle, y: islet.y + islet.height + GAP },
        { side: 'right', ...middle, x: islet.x + islet.width + GAP }, { side: 'left', ...middle, x: islet.x - width - GAP }].map(spot => ({ side: spot.side, box: onBoard(spot) }));
      // Several offers would hide the island from their maker, who still builds on it: on a narrow board they go to the lower edge, over the maker's own islet.
      const low = element.querySelector('.offer-said') && width > offsetWidth / 2 ? spots.find(({ side }) => side === 'below') : undefined;
      const spot = low ?? spots.find(({ box }) => !speech.some(said => shared(box, said)) && [...islets.values()].every(other => shared(box, other) <= MAX_COVERED * other.width * other.height)) ?? spots[0]!;
      box = spot.box;
      const upright = spot.side === 'above' || spot.side === 'below';
      element.dataset.side = spot.side;
      element.toggleAttribute('data-over', shared(box, islet) > 0); // no room beside it: then the bubble says whose it is
      element.style.setProperty('--tail', `${upright ? clamp(islet.x + islet.width * HOUSE_AT.x - box.x, TAIL_MARGIN, width - TAIL_MARGIN) : clamp(islet.y + islet.height * HOUSE_AT.y - box.y, TAIL_MARGIN, height - TAIL_MARGIN)}px`);
    }
    placed.push(box);
    element.style.translate = `${box.x}px ${box.y}px`;
  }
}

const seatColor = (game: VisibleGame, id: string) => ({ '--seat': SEAT_PAINT[game.players.findIndex(player => player.id === id)] }) as CSSProperties;
function Cards({ game, hand }: { game: VisibleGame; hand: Hand }) {
  return <>{game.cardTypes.filter(({ id }) => amount(hand, id)).map(({ id }) => <span key={id} className="offer-card" role="img" aria-label={`${amount(hand, id)} ${cardLabel(id)}`} title={cardLabel(id)}>
    <img src={cardAsset(id)} alt=""/><strong>{amount(hand, id)}</strong></span>)}</>;
}

/**
 * The open trade offers: a speech bubble at the islet of the player who made them. That player sees every opponent's reply to a single
 * offer at their islet; the replies to several stand in the bubble, each with its offer, because the islets of a phone have no room for them.
 */
export function TradeOffer(props: Props) {
  // Only the player whose turn it is makes offers, so all of them share one bubble.
  const maker = props.game.offers[0]?.from;
  // A knight's robber comes first: nobody can answer until it stands, and the board has to be free for it.
  return maker && props.game.phase === 'action' ? <Offers key={maker} maker={maker} {...props}/> : null;
}

function Offers({ maker, ...props }: Props & { maker: string }) {
  const { snapshot: { viewerId }, game, act } = props;
  const overlay = useRef<HTMLDivElement>(null);
  // The board is dragged and zoomed outside React, so the signs follow it frame by frame while an offer is open.
  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => { placeSigns(overlay.current!); frame = requestAnimationFrame(follow); };
    follow();
    return () => cancelAnimationFrame(frame);
  }, []);

  const mine = maker === viewerId, from = game.players.find(player => player.id === maker)!;
  const several = game.offers.length > 1;

  return <div ref={overlay} className="trade-offers">
    <section className="offer-bubble" role="status" aria-label={several ? 'Trade offers' : 'Trade offer'} data-at={maker} style={seatColor(game, maker)}>
      <strong className="offer-name">{mine ? several ? 'Your offers' : 'Your offer' : `${from.name} offers`}</strong>
      <div className="offer-list">{game.offers.map((offer, i) => <Offer key={offer.id} offer={offer} number={several ? i + 1 : undefined} from={from.name} {...props}/>)}</div>
    </section>
    {mine && !several && <Replies offer={game.offers[0]!} game={game} act={act}/>}
  </div>;
}

/** What every opponent says to an offer of the viewer, with a button to trade with those who accept. */
function Replies({ offer, game, act }: Pick<Props, 'game' | 'act'> & { offer: OpenOffer }) {
  return <>{game.players.filter(player => player.id !== offer.from).map(player => {
    const { status, resource } = offer.responses[player.id] ?? {};
    const name = <span className="offer-name">{player.name}</span>;
    return status === 'accepted'
      ? <button key={player.id} className="offer-reply accepted" data-reply="" data-at={player.id} style={seatColor(game, player.id)} aria-label={`Accept trade with ${player.name}`}
        onClick={() => act({ type: 'acceptTrade', offerId: offer.id, partnerId: player.id })}>
        {name}{resource && <img src={cardAsset(resource)} alt=""/>}<Check/>Trade</button>
      : <span key={player.id} className={`offer-reply ${status ?? ''}`} data-reply="" data-at={player.id} style={seatColor(game, player.id)} role="img"
        aria-label={`${player.name}: ${status ?? 'waiting'}`}>{name}{status ? <><X/>No</> : <Hourglass/>}</span>;
  })}</>;
}

/** One offer in the bubble. It has a `number` when several are open. */
function Offer({ snapshot: { viewerId }, game, self, act, offer, number, from }: Props & { offer: OpenOffer; number?: number; from: string }) {
  const [picked, setPicked] = useState<string>();
  const mine = offer.from === viewerId;
  const hand = self?.hand ?? {}, reply = offer.responses[viewerId];
  const payable = game.cardTypes.filter(card => card.kind === 'resource' && amount(hand, card.id) && !amount(offer.give, card.id)).map(card => card.id);
  // A picked card can be spent or stolen while the offer is open.
  const payment = [picked, reply?.resource, ...payable].find(card => card && payable.includes(card));
  const missing = game.cardTypes.filter(({ id }) => amount(offer.receive, id) > amount(hand, id)).map(({ id }) => `${amount(offer.receive, id) - amount(hand, id)} ${cardLabel(id)}`);
  const canPay = offer.receiveAny ? !!payment : hasCards(hand, offer.receive);
  const accepted = reply?.status === 'accepted' && (!offer.receiveAny || reply.resource === payment);
  const note = !canPay ? offer.receiveAny ? 'You have no other resource to give' : `You are missing ${missing.join(', ')}`
    : accepted ? `Accepted. ${from} chooses whom to trade with` : reply?.status === 'rejected' ? 'You rejected this' : '';
  const answers = !mine && !!self;

  return <div className="offer-row" role={number ? 'group' : undefined} aria-label={number ? `Offer ${number}` : undefined}>
    <div className="offer-swap">
      <div><small>{answers ? 'You get' : mine ? 'You give' : 'Gives'}</small><div className="offer-cards"><Cards game={game} hand={offer.give}/></div></div>
      <ArrowRight aria-label="for"/>
      <div><small>{!answers ? mine ? 'You get' : 'Wants' : offer.receiveAny && payable.length > 1 ? 'Pick what you give' : 'You give'}</small><div className="offer-cards">
        {!offer.receiveAny ? <Cards game={game} hand={offer.receive}/>
          : answers && payable.length ? payable.map(card => <button key={card} className="offer-card" aria-label={`Pay with ${cardLabel(card)}`} title={cardLabel(card)}
            aria-pressed={card === payment} onClick={() => setPicked(card)}><img src={cardAsset(card)} alt=""/></button>)
            : <span className="offer-card" role="img" aria-label="any resource" title="Any resource"><img src={GAME_ART.wildcard} alt=""/></span>}
      </div></div>
      {mine && <button className="btn-secondary" aria-label="Cancel trade offer" onClick={() => act({ type: 'cancelTrade', offerId: offer.id })}>Cancel</button>}
      {answers && <div className="offer-answers">
        <button className="btn-primary" aria-pressed={accepted} disabled={!canPay || accepted}
          onClick={() => act({ type: 'respondTrade', offerId: offer.id, accept: true, resource: offer.receiveAny ? payment : undefined })}><Check/>Accept</button>
        <button className="btn-secondary" aria-pressed={reply?.status === 'rejected'} disabled={reply?.status === 'rejected'}
          onClick={() => act({ type: 'respondTrade', offerId: offer.id, accept: false })}><X/>Reject</button>
      </div>}
    </div>
    {answers && note && <p>{note}</p>}
    {mine && number && <div className="offer-said"><Replies offer={offer} game={game} act={act}/></div>}
  </div>;
}
