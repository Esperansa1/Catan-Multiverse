import { useEffect, useRef, type CSSProperties } from 'react';
import { amount, sumHand } from '@hex/rules';
import { GAME_ART, cardAsset, cardLabel } from './constants';
import { Countdown } from './Countdown';
import { clientModulesFor } from './modules';
import type { ModuleContext } from './modules';
import type { SelfPlayer, Snapshot, VisibleGame } from './types';

interface Props { snapshot: Snapshot; game: VisibleGame; isHost: boolean; clockOffset: number; ctx: ModuleContext; send: (command: object) => void }

export function GameLog({ game, roomId }: { game: VisibleGame; roomId: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [game.log.length]);
  return <div className="event-scroll"><strong>Game log</strong><p>{game.lastEvent}</p>
    <ol className="log-entries" aria-label="Game log">{game.log.slice(-60).map(entry =>
      <li key={entry.id} className={entry.to ? 'log-private' : ''}>{entry.text}</li>)}</ol>
    <div ref={end}/><small>Room {roomId}</small></div>;
}

export function Sidebar({ snapshot, game, isHost, clockOffset, ctx, send }: Props) {
  const current = game.players[game.turn];
  const soonest = Math.min(game.deadline ?? Infinity, ...game.pending.map(d => d.deadline ?? Infinity));
  return <aside className="game-sidebar">
    <GameLog game={game} roomId={snapshot.roomId}/>
    {Number.isFinite(soonest) && <div className="timer-row"><span className="section-kicker">Time left</span>
      <Countdown deadline={soonest} offset={clockOffset} label="Time left"/></div>}
    <div className="bank-panel" data-bank>
      <img className="bank-icon" src={GAME_ART.bank} alt="Bank"/>
      {game.cardTypes.map(card => <div className="bank-card" key={card.id} data-bank-resource={card.id}>
        <img src={cardAsset(card.id)} alt={cardLabel(card.id)}/>
        <strong>{amount(game.bank, card.id)}</strong>
      </div>)}
      <div className="bank-card"><img src={GAME_ART.developmentBack} alt="Development cards"/>
        <strong>{game.developmentRemaining}</strong></div>
    </div>
    {clientModulesFor(game.expansions).map(module => <div key={module.id}>{module.sidebarPanels?.(ctx)}</div>)}
    <div className="rail-header"><span className="section-kicker">Players</span><strong>{game.players.length}</strong></div>
    <div className="player-list">{game.players.map(player => <div
      className={`player-line ${player.id === current?.id ? 'current' : ''}`}
      key={player.id} data-player-hand={player.id}>
      <span className="player-avatar" style={{ '--player-color': player.color } as CSSProperties}>{player.name[0]?.toUpperCase()}</span>
      <span className="player-name"><strong>{player.name}{player.id === snapshot.viewerId && ' (you)'}</strong><small>{snapshot.sandbox && player.id !== snapshot.viewerId ? 'Demo player' : !player.connected ? 'Offline' : player.id === current?.id ? 'Taking a turn' : 'At the table'}</small></span>
      <span className="player-stat" aria-label={`${player.victoryPoints} victory points`}>
        <img src={GAME_ART.developmentBack} alt=""/><strong>{player.victoryPoints}</strong></span>
      <span className="player-stat" aria-label={`${player.id === snapshot.viewerId ? sumHand((player as SelfPlayer).hand) : player.resourceCount} resource cards`}>
        <img src={GAME_ART.resourceBack} alt=""/>
        <strong>{player.id === snapshot.viewerId ? sumHand((player as SelfPlayer).hand) : player.resourceCount}</strong></span>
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
    </div>)}</div>
  </aside>;
}
