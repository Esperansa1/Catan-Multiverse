import { useEffect, useRef, type CSSProperties } from 'react';
import { sumHand } from '@hex/rules';
import { GAME_ART, bankLabel, cardAsset, cardLabel } from './constants';
import { Chat } from './Chat';
import { Countdown } from './Countdown';
import { clientModulesFor } from './modules';
import type { ModuleContext } from './modules';
import type { SelfPlayer, Snapshot, VisibleGame } from './types';

interface Props {
  snapshot: Snapshot; game: VisibleGame; isHost: boolean; ctx: ModuleContext; send: (command: object) => void;
  /** Soonest turn or decision deadline; shown in the current player's row. `alert` beeps for this viewer. */
  deadline?: number; clockOffset: number; alert: boolean;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A log line with player names in their colour and card counts ("2 grain") drawn as card icons. */
function LogText({ game, text }: { game: VisibleGame; text: string }) {
  const names = game.players.filter(player => player.name).map(player => escapeRegExp(player.name)).sort((a, b) => b.length - a.length);
  const cards = game.cardTypes.map(card => escapeRegExp(card.id));
  const pattern = new RegExp(`(${[...names, `\\d+ (?:${cards.join('|')})\\b`].join('|')})`);
  const parts = text.split(pattern);
  const isCards = (part = '') => /^\d+ /.test(part) && game.cardTypes.some(type => type.id === part.split(' ')[1]);
  return <>{parts.map((part, index) => {
    if (part === ', ' && isCards(parts[index - 1]) && isCards(parts[index + 1])) return ' ';
    const player = game.players.find(entry => entry.name === part);
    if (player) return <b key={index} className="log-name" style={{ color: player.color }}>{part}</b>;
    const [count, card = ''] = part.split(' ');
    if (isCards(part)) return <span key={index} className="log-cards"
      aria-label={part} title={`${count} ${cardLabel(card)}`}>{Array.from({ length: Math.min(Number(count), 10) }, (_, i) =>
        <img key={i} src={cardAsset(card)} alt=""/>)}</span>;
    return part;
  })}</>;
}

export function GameLog({ game, roomId }: { game: VisibleGame; roomId: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [game.log.length]);
  return <div className="event-scroll scroll"><strong className="panel-title">Game log</strong><p>{game.lastEvent}</p>
    <ol className="log-entries" aria-label="Game log">{game.log.slice(-60).map(entry =>
      <li key={entry.id} data-log-id={entry.id} className={entry.to ? 'log-private' : ''}><LogText game={game} text={entry.text}/></li>)}</ol>
    <div ref={end}/><small>Room {roomId}</small></div>;
}

export function Sidebar({ snapshot, game, isHost, ctx, send, deadline, clockOffset, alert }: Props) {
  const current = game.players[game.turn];
  return <aside className="game-sidebar">
    <GameLog game={game} roomId={snapshot.roomId}/>
    {!snapshot.sandbox && <Chat snapshot={snapshot} send={send}/>}
    <div className="bank-panel" data-bank>
      <img className="bank-icon" src={GAME_ART.bank} alt="Bank"/>
      {game.cardTypes.map(card => <div className="bank-card" key={card.id} data-bank-resource={card.id}>
        <img src={cardAsset(card.id)} alt={cardLabel(card.id)}/>
        <strong>{bankLabel(game, card.id)}</strong>
      </div>)}
      <div className="bank-card" data-bank-development><img src={GAME_ART.developmentBack} alt="Development cards"/>
        <strong>{game.developmentRemaining}</strong></div>
    </div>
    {clientModulesFor(game.expansions).map(module => <div key={module.id} className="module-panel scroll">{module.sidebarPanels?.(ctx)}</div>)}
    <section className="players-panel" aria-label="Players">
    <div className="rail-header"><span className="section-kicker">Players</span><strong>{game.players.length}</strong></div>
    <div className="player-list">{game.players.map(player => {
      const isSelf = player.id === snapshot.viewerId;
      const resources = isSelf ? sumHand((player as SelfPlayer).hand) : player.resourceCount ?? 0;
      const developments = isSelf ? (player as SelfPlayer).development.length : player.developmentCount ?? 0;
      return <div className={`player-line ${player.id === current?.id ? 'current' : ''} ${isSelf ? 'self' : ''}`}
      key={player.id} data-player-hand={player.id}>
      <span className="player-avatar" style={{ '--player-color': player.color } as CSSProperties}>{player.name[0]?.toUpperCase()}
        <b className="vp-badge" title="Victory points" aria-label={`${player.victoryPoints} victory points`}>{player.victoryPoints}</b></span>
      <span className="player-name"><strong>{player.name}{isSelf && ' (you)'}</strong><small>{player.id === current?.id && deadline !== undefined && player.connected
        ? <Countdown deadline={deadline} offset={clockOffset} label="Time left" alert={alert}/>
        : snapshot.sandbox && !isSelf ? 'Demo player' : !player.connected ? 'Offline' : player.id === current?.id ? 'Taking a turn' : 'At the table'}</small></span>
      <span className="player-stat" title="Resource cards" aria-label={`${resources} resource cards`}>
        <img src={GAME_ART.resourceBack} alt=""/><strong>{resources}</strong></span>
      <span className="player-stat" title="Development cards" aria-label={`${developments} development cards`}>
        <img src={GAME_ART.developmentBack} alt=""/><strong>{developments}</strong></span>
      <span className={`player-achievement ${game.largestArmy === player.id ? 'awarded' : ''}`}
        title={`${player.playedKnights} knights played${game.largestArmy === player.id ? ' · Largest Army' : ''}`}
        aria-label={`${player.playedKnights} knights played`}>
        <img src={GAME_ART.largestArmy} alt=""/><strong>{player.playedKnights}</strong></span>
      <span className={`player-achievement ${game.longestRoad === player.id ? 'awarded' : ''}`}
        title={`${game.roadLengths?.[player.id] ?? 0} connected roads${game.longestRoad === player.id ? ' · Longest Road' : ''}`}
        aria-label={`Longest road path: ${game.roadLengths?.[player.id] ?? 0}`}>
        <img src={GAME_ART.longestRoad} alt=""/><strong>{game.roadLengths?.[player.id] ?? 0}</strong></span>
      {!player.connected && isHost && <button className="small-button" onClick={() =>
        send({ type: 'replaceSeat', playerId: player.id })}>
        {snapshot.replacementSeat === player.id ? 'Seat open' : 'Replace'}
      </button>}
    </div>;
    })}</div>
    </section>
  </aside>;
}
