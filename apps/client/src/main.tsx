import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Client, Room } from '@colyseus/sdk';
import { Action, GAME_RULES, GameState, Hand, MAPS, RESOURCES, Resource, emptyHand, sumHand } from '@hex/rules';
import { Board } from './Board';
import { BUILD_COST_LABELS, COPY, RESOURCE_LABELS, SERVER_URL } from './constants';
import './style.css';
import './game.css';

interface Seat { id: string; name: string; color: string; connected: boolean; ready: boolean }
type VisibleGame = Omit<GameState, 'players' | 'deck'> & {
  players: (GameState['players'][number] & { resourceCount?: number; developmentCount?: number })[];
  legal: { settlements: string[]; roads: string[]; cities: string[] };
};
interface Snapshot { roomId: string; viewerId: string; hostId: string; seats: Seat[]; mapId: string; seed: number; maps: typeof MAPS; replacementSeat?: string; game?: VisibleGame }
const client = new Client(SERVER_URL);
const tokenKey = (id: string) => `hex-harbor:${id}`;
const queryRoom = () => new URLSearchParams(location.search).get('room');
function HandEditor({ value, onChange }: { value: Hand; onChange: (value: Hand) => void }) {
  return <div className="hand-editor">{RESOURCES.map(r => <label key={r}>{RESOURCE_LABELS[r]}<input type="number" min="0" max={GAME_RULES.startingBankPerResource} value={value[r]} onChange={e => onChange({ ...value, [r]: Math.max(0, Number(e.target.value) || 0) })}/></label>)}</div>;
}
function ResourceSelect({ value, onChange }: { value: Resource; onChange: (value: Resource) => void }) {
  return <select value={value} onChange={e => onChange(e.target.value as Resource)}>{RESOURCES.map(r => <option key={r} value={r}>{RESOURCE_LABELS[r]}</option>)}</select>;
}
function App() {
  const [room, setRoom] = useState<Room>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [name, setName] = useState(localStorage.getItem('hex-harbor:name') || '');
  const [roomCode, setRoomCode] = useState(queryRoom() || '');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'settlement' | 'road' | 'city' | 'robber' | null>(null);
  const [give, setGive] = useState<Hand>(emptyHand());
  const [receive, setReceive] = useState<Hand>(emptyHand());
  const [discard, setDiscard] = useState<Hand>(emptyHand());
  const [target, setTarget] = useState('');
  const [bankGive, setBankGive] = useState<Resource>('brick');
  const [bankReceive, setBankReceive] = useState<Resource>('grain');
  const [victim, setVictim] = useState('');
  const [devResource, setDevResource] = useState<Resource>('brick');
  const [devResourceTwo, setDevResourceTwo] = useState<Resource>('grain');
  const [chosenSeed, setChosenSeed] = useState('');
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tableInfoOpen, setTableInfoOpen] = useState(false);
  const game = snapshot?.game;
  const self = game?.players.find(p => p.id === snapshot?.viewerId);
  const isTurn = game?.players[game.turn]?.id === snapshot?.viewerId;
  const isHost = snapshot?.hostId === snapshot?.viewerId;
  const paused = game?.players.some(p => !p.connected) ?? false;
  const send = (command: object) => room?.send('command', command);
  const act = (action: Action | object) => send({ type: 'action', action });
  const rate = useMemo(() => {
    if (!game || !self) return GAME_RULES.defaultTradeRate;
    const ports = [...self.settlements, ...self.cities].map(v => game.board.vertices[v]?.port);
    return ports.includes(bankGive) ? GAME_RULES.resourcePortRate : ports.includes('any') ? GAME_RULES.genericPortRate : GAME_RULES.defaultTradeRate;
  }, [game, self, bankGive]);

  async function connect(create: boolean) {
    setError('');
    try {
      const cleanName = name.trim() || 'Player';
      localStorage.setItem('hex-harbor:name', cleanName);
      const id = roomCode.trim();
      const joined = create ? await client.create('game', { name: cleanName }) : await client.joinById(id, { name: cleanName, token: localStorage.getItem(tokenKey(id)) });
      setRoom(joined);
      setRoomCode(joined.roomId);
      history.replaceState(null, '', `?room=${joined.roomId}`);
      joined.onMessage('identity', (data: { token: string; roomId: string }) => localStorage.setItem(tokenKey(data.roomId), data.token));
      joined.onMessage('snapshot', (data: Snapshot) => { setSnapshot(data); setChosenSeed(String(data.seed)); });
      joined.onMessage('error', (data: { message: string }) => setError(data.message));
      joined.onLeave(() => { setRoom(undefined); setError('Connection lost. Rejoin using this room code.'); });
      joined.send('command', { type: 'hello' });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not join room'); }
  }
  useEffect(() => { if (queryRoom() && localStorage.getItem(tokenKey(queryRoom()!))) void connect(false); }, []);
  useEffect(() => {
    if (game?.phase === 'setupSettlement') setMode('settlement');
    else if (game?.phase === 'setupRoad') setMode('road');
    else if (game?.phase === 'robber') setMode('robber');
    else setMode(null);
  }, [game?.phase, game?.setupStep]);

  const boardClick = (kind: string, id: string) => {
    if (kind === 'settlement') act({ type: 'placeSettlement', vertex: id });
    if (kind === 'road') act({ type: 'placeRoad', edge: id });
    if (kind === 'city') act({ type: 'upgradeCity', vertex: id });
    if (kind === 'robber' && game) {
      const candidates = opponents.filter(p => (p.resourceCount ?? 0) > 0 && game.board.hexes[id]!.vertices.some(vertex => p.settlements.includes(vertex) || p.cities.includes(vertex)));
      const chosen = candidates.find(p => p.id === victim) ?? candidates[0];
      act({ type: 'moveRobber', hex: id, victim: chosen?.id });
    }
  };
  const opponents = game?.players.filter(p => p.id !== snapshot?.viewerId) ?? [];
  const availableVictims = game && mode === 'robber' ? opponents.filter(p => (p.resourceCount ?? 0) > 0) : [];

  return <div className="app-shell">
    <header className="masthead"><div className="brand-mark">✦</div><div><div className="eyebrow">THE TABLE IS SET</div><h1>{COPY.title}</h1></div><div className="masthead-right">{snapshot ? <><span className="room-label">ROOM CODE</span><button className="code" onClick={() => navigator.clipboard.writeText(`${location.origin}?room=${snapshot.roomId}`)} title="Copy invite link">{snapshot.roomId} ↗</button></> : <span>PRIVATE MULTIPLAYER</span>}</div></header>
    {!room || !snapshot ? <main className="welcome"><div className="welcome-copy"><span className="eyebrow">GATHER · TRADE · BUILD</span><h2>Every island begins<br/>with a few good people.</h2><p>Settle a new shore with friends. Create a private table, share its link, and let the dice decide the rest.</p></div><div className="welcome-panel"><label>Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="How should we call you?"/></label><button className="primary" onClick={() => void connect(true)}>{COPY.create}<span>→</span></button><div className="divider">OR JOIN A FRIEND</div><label>Room code<input value={roomCode} onChange={e => setRoomCode(e.target.value)} placeholder="Paste a code or use an invite link"/></label><button className="secondary" disabled={!roomCode.trim()} onClick={() => void connect(false)}>{COPY.join}<span>→</span></button>{error && <p className="error" role="alert">{error}</p>}</div></main> : !game ? <main className="lobby"><div className="lobby-heading"><span className="eyebrow">PRIVATE TABLE · {snapshot.seats.length}/{GAME_RULES.maxPlayers} PLAYERS</span><h2>Gather your crew.</h2><p>Share the invite link, choose a map, then ready up to begin.</p></div><div className="lobby-grid"><section className="panel"><h3>Players</h3>{snapshot.seats.map(seat => <div className="seat" key={seat.id}><span className="seat-avatar" style={{ background: seat.color }}>{seat.name[0]?.toUpperCase()}</span><span>{seat.name}{seat.id === snapshot.hostId && <small> HOST</small>}</span><strong>{seat.connected ? seat.ready ? 'READY' : 'WAITING' : 'OFFLINE'}</strong>{isHost && !seat.connected && <button className="tiny-button" onClick={() => send({ type: 'removeSeat', playerId: seat.id })}>Remove</button>}</div>)}{Array.from({ length: GAME_RULES.maxPlayers - snapshot.seats.length }, (_, i) => <div className="seat empty-seat" key={i}>Open seat <span>Invite a friend</span></div>)}<button className="secondary full" onClick={() => navigator.clipboard.writeText(`${location.origin}?room=${snapshot.roomId}`)}>Copy invite link ↗</button></section><section className="panel"><h3>Island setup</h3><p className="muted">The host chooses the board before everyone readies up.</p><label>Map<select disabled={!isHost} value={snapshot.mapId} onChange={e => send({ type: 'configure', mapId: e.target.value, seed: snapshot.seed })}>{snapshot.maps.map(map => <option key={map.id} value={map.id}>{map.name}</option>)}</select></label><p className="map-note">{snapshot.maps.find(m => m.id === snapshot.mapId)?.description}</p><label>Map seed<input disabled={!isHost || snapshot.mapId !== 'random'} type="number" min="1" value={chosenSeed} onChange={e => setChosenSeed(e.target.value)} onBlur={() => send({ type: 'configure', mapId: snapshot.mapId, seed: Number(chosenSeed) })}/></label><button className="primary full" onClick={() => isHost && snapshot.seats.every(s => s.ready) ? send({ type: 'start' }) : send({ type: 'ready', value: !snapshot.seats.find(s => s.id === snapshot.viewerId)?.ready })}>{isHost && snapshot.seats.length >= GAME_RULES.minPlayers && snapshot.seats.every(s => s.ready) ? 'Start game →' : snapshot.seats.find(s => s.id === snapshot.viewerId)?.ready ? 'Cancel ready' : COPY.ready}</button><p className="fine-print">Three or four players are needed to begin.</p></section></div>{error && <p className="error" role="alert">{error}</p>}</main> : <main className="game-layout">
  <section className="table-area">
    <div className="game-tools" aria-label="Table controls">
      <button title="Room and map" onClick={() => setTableInfoOpen(value => !value)}>☰</button>
      <button title="Game rules" onClick={() => setTableInfoOpen(value => !value)}>?</button>
    </div>
    {tableInfoOpen && <div className="table-info"><strong>{snapshot.maps.find(m => m.id === game.mapId)?.name}</strong><span>First to {game.targetScore} points</span><button onClick={() => navigator.clipboard.writeText(`${location.origin}?room=${snapshot.roomId}`)}>Copy invite link ↗</button><button onClick={() => setTableInfoOpen(false)}>Close</button></div>}
    <div className="table-top"><div><span className="eyebrow">{snapshot.maps.find(m => m.id === game.mapId)?.name.toUpperCase()}</span><h2>{game.phase === 'finished' ? `${game.players.find(p => p.id === game.winner)?.name} wins the island` : `${game.players[game.turn]?.name}'s turn`}</h2></div><div className="turn-badge">{game.dice ? `${game.dice[0]} + ${game.dice[1]} = ${game.dice[0]+game.dice[1]}` : COPY[game.phase]}</div></div>
    {paused && <div className="pause-banner">Game paused while a player is disconnected. {isHost && 'Select their seat to allow a replacement.'}</div>}
    <Board board={game.board} players={game.players} legal={game.legal} mode={mode} onVertex={id => boardClick(mode || '', id)} onEdge={id => boardClick('road', id)} onHex={id => boardClick('robber', id)}/>
    <div className="board-message">{game.lastEvent}</div>
  </section>
  <aside className="sidebar">
    <section className="table-feed"><div className="feed-heading">Table <span>● LIVE</span></div><div className="feed-message">{game.lastEvent}</div><div className="feed-help">Private room · {snapshot.roomId}</div></section>
    <section className="player-list" aria-label="Players">{game.players.map(p => <div className={`player-line ${p.id === game.players[game.turn]?.id ? 'current' : ''} ${p.id === snapshot.viewerId ? 'self' : ''}`} key={p.id}><span className="player-avatar" style={{ borderColor: p.color, color: p.color }}>♟</span><div className="player-name"><strong>{p.name}{p.id === snapshot.viewerId && ' (you)'}</strong><small>{!p.connected ? 'Offline' : p.id === game.players[game.turn]?.id ? 'Playing now' : 'At the table'}</small></div><span className="player-stat"><strong>{p.victoryPoints}</strong><small>VP</small></span><span className="player-stat"><strong>{p.id === snapshot.viewerId ? sumHand(p.hand!) : p.resourceCount}</strong><small>Cards</small></span>{!p.connected && isHost && <button className="tiny-button" onClick={() => send({ type: 'replaceSeat', playerId: p.id })}>{snapshot.replacementSeat === p.id ? 'Seat open' : 'Replace'}</button>}</div>)}</section>
    <section className="hand-panel"><div className="hand-title">Your hand <span>{self?.hand ? sumHand(self.hand) : 0} cards</span></div><div className="resource-grid">{RESOURCES.map(r => <div className={`resource ${r}`} key={r} title={RESOURCE_LABELS[r]}><strong>{self?.hand?.[r] ?? 0}</strong><span>{RESOURCE_LABELS[r]}</span></div>)}</div><div className="development-row"><span>Development</span><strong>{self?.development.length ?? 0}</strong></div></section>
  </aside>
  <section className="game-dock">
    <div className="action-panel"><span className="dock-phase">YOUR MOVE</span><h3>{COPY[game.phase]}</h3>{game.phase.startsWith('setup') && <p>Choose a highlighted {game.phase === 'setupRoad' ? 'edge' : 'corner'} on the board.</p>}{game.phase === 'robber' && isTurn && <div className="robber-controls"><span>Choose a player, then a hex</span><select value={victim} onChange={e => setVictim(e.target.value)}><option value="">No player</option>{availableVictims.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}{game.phase === 'discard' && game.discards[snapshot.viewerId] && <div className="discard-controls"><span>Return {game.discards[snapshot.viewerId]} cards</span><HandEditor value={discard} onChange={setDiscard}/><button disabled={sumHand(discard) !== game.discards[snapshot.viewerId]} onClick={() => { act({ type: 'discard', cards: discard }); setDiscard(emptyHand()); }}>Discard cards</button></div>}{error && <p className="error" role="alert">{error}</p>}</div>
    <div className="dock-actions">{game.offers.some(offer => offer.to === snapshot.viewerId) && <button className="dock-button offer-alert" onClick={() => setTradeOpen(true)}><span className="dock-icon">✉</span><span>Offer received</span></button>}
      {game.phase === 'roll' && isTurn && <><button className="dock-button primary-dock" disabled={paused} onClick={() => act({ type: 'roll' })}>⚄ <span>Roll dice</span></button>{game.freeRoads > 0 && <button className={`dock-button ${mode === 'road' ? 'selected' : ''}`} onClick={() => setMode(mode === 'road' ? null : 'road')}>Road <small>{game.freeRoads} free</small></button>}</>}
      {game.phase === 'action' && isTurn && <><button className={`dock-button ${tradeOpen ? 'selected' : ''}`} onClick={() => setTradeOpen(value => !value)}><span className="dock-icon">⇄</span><span>Trade</span></button><button className={`dock-button ${mode === 'road' ? 'selected' : ''}`} onClick={() => setMode(mode === 'road' ? null : 'road')} disabled={!game.legal.roads.length}><img src="/road_gold.svg" alt=""/><span>Road</span><small>{BUILD_COST_LABELS.road}</small></button><button className={`dock-button ${mode === 'settlement' ? 'selected' : ''}`} onClick={() => setMode(mode === 'settlement' ? null : 'settlement')} disabled={!game.legal.settlements.length}><img src="/settlement_gold.svg" alt=""/><span>Settlement</span><small>{BUILD_COST_LABELS.settlement}</small></button><button className={`dock-button ${mode === 'city' ? 'selected' : ''}`} onClick={() => setMode(mode === 'city' ? null : 'city')} disabled={!game.legal.cities.length}><img src="/city_gold.svg" alt=""/><span>City</span><small>{BUILD_COST_LABELS.city}</small></button><button className="dock-button" onClick={() => act({ type: 'buyDevelopment' })}><img src="/card_development.svg" alt=""/><span>Development</span></button><button className="dock-button primary-dock" onClick={() => act({ type: 'endTurn' })}><span className="dock-icon">»</span><span>End turn</span></button></>}
      {game.phase === 'finished' && <div className="finished-message">Game complete</div>}
    </div>
  </section>
  {game.phase === 'action' && tradeOpen && <div className="trade-overlay" role="dialog" aria-label="Trade"><div className="trade-window"><div className="trade-header"><h3>Trade</h3><button onClick={() => setTradeOpen(false)} aria-label="Close trade">×</button></div><div className="trade-content"><section><h4>Trade with the bank</h4><div className="trade-row"><ResourceSelect value={bankGive} onChange={setBankGive}/><span>{rate} for 1</span><ResourceSelect value={bankReceive} onChange={setBankReceive}/></div><button className="trade-submit" disabled={!isTurn} onClick={() => act({ type: 'bankTrade', give: bankGive, receive: bankReceive, rate })}>Trade with bank</button></section><section><h4>Offer to a player</h4><select value={target} onChange={e => setTarget(e.target.value)}><option value="">Choose a player</option>{opponents.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select><label>You give</label><HandEditor value={give} onChange={setGive}/><label>You receive</label><HandEditor value={receive} onChange={setReceive}/><button className="trade-submit" disabled={!target || !isTurn} onClick={() => act({ type: 'offerTrade', to: target, give, receive })}>Send offer</button></section></div>{game.offers.length > 0 && <div className="trade-offers"><h4>Open offers</h4>{game.offers.map(offer => <div className="offer" key={offer.id}><strong>{game.players.find(p => p.id === offer.from)?.name} offers</strong><p>{RESOURCES.filter(r => offer.give[r]).map(r => `${offer.give[r]} ${r}`).join(', ')} for {RESOURCES.filter(r => offer.receive[r]).map(r => `${offer.receive[r]} ${r}`).join(', ')}</p>{offer.to === snapshot.viewerId && <button onClick={() => act({ type: 'acceptTrade', offerId: offer.id })}>Accept</button>}<button onClick={() => act({ type: 'cancelTrade', offerId: offer.id })}>Dismiss</button></div>)}</div>}</div></div>}
  {!!self?.development.length && <div className="development-tray"><span>Play a development card</span>{self.development.map((card, i) => <button key={`${card}-${i}`} disabled={!isTurn || !['roll','action'].includes(game.phase) || card === 'victoryPoint' || self.development.filter(d => d === card).length <= self.newDevelopment.filter(d => d === card).length || game.playedDevelopmentThisTurn} onClick={() => act({ type: 'playDevelopment', card, resource: devResource, resources: [devResource, devResourceTwo] })}>{card.replace(/([A-Z])/g, ' $1')}</button>)}<ResourceSelect value={devResource} onChange={setDevResource}/><ResourceSelect value={devResourceTwo} onChange={setDevResourceTwo}/></div>}
</main>}
    <footer className="site-footer"><span>HEX HARBOR · PRIVATE PROTOTYPE</span><span>Inspired by the tabletop game designed by Klaus Teuber</span></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
