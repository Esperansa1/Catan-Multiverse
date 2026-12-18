import { useState } from 'react';
import { ArrowRight, Copy, Hexagon, Plus } from 'lucide-react';
import { GAME_RULES, TIMER_PRESETS } from '@hex/rules';
import { Chat } from './Chat';
import { COPY } from './constants';
import { PreviewIsland } from './PreviewIsland';
import type { Snapshot } from './types';

const inviteUrl = (id: string) => `${location.origin}?room=${id}`;
const timerPreset = (snapshot: Snapshot) =>
  (Object.entries(TIMER_PRESETS).find(([, t]) => t.turnMs === snapshot.timers.turnMs && t.decisionMs === snapshot.timers.decisionMs)?.[0]) ?? 'off';
const TIMER_LABELS: Record<keyof typeof TIMER_PRESETS, string> = { off: 'No timer', relaxed: 'Relaxed (3 min turns)', brisk: 'Brisk (75 s turns)' };

interface Props { snapshot: Snapshot; isHost: boolean; error: string; send: (command: object) => void }

export function Lobby({ snapshot, isHost, error, send }: Props) {
  const [chosenSeed, setChosenSeed] = useState(String(snapshot.seed));
  const currentSeat = snapshot.seats.find(seat => seat.id === snapshot.viewerId);
  const everyoneReady = snapshot.seats.every(seat => seat.ready);
  const map = snapshot.maps.find(candidate => candidate.id === snapshot.mapId);
  const expansion = snapshot.expansions.find(entry => entry.id === snapshot.expansion);
  const scenarioMap = snapshot.maps.some(candidate => candidate.scenario === snapshot.scenario && snapshot.expansion && candidate.expansions.includes(snapshot.expansion));
  const seatLimit = Math.min(GAME_RULES.maxPlayers, Math.max(...(map?.supportedPlayers ?? [GAME_RULES.maxPlayers])));
  const playersNeeded = Math.max(0, Math.min(...(map?.supportedPlayers ?? [GAME_RULES.minPlayers])) - snapshot.seats.length);
  const canStart = isHost && playersNeeded === 0 && everyoneReady;
  return <main className="lobby-screen">
    <header className="lobby-top"><div className="lobby-brand wordmark">Hex Harbor</div><div className="lobby-room"><span>Private room</span><button className="btn-secondary" aria-label="Copy invite link" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>{snapshot.roomId}<Copy/></button></div></header>
    <div className="lobby-main">
      <section className="lobby-intro">
        <span className="section-kicker">Before the first roll</span>
        <h1>Gather around<br/>the table</h1>
        <p>Invite your crew, choose an island, and ready up. The host begins when everyone is set.</p>
        <PreviewIsland className="lobby-art"/>
      </section>
      <section className="lobby-controls">
        <div className="lobby-heading"><h2>Players</h2><small>{snapshot.seats.length} of {seatLimit} seats</small></div>
        <div className="seat-list">{snapshot.seats.map(seat => <div className="seat" key={seat.id}>
          <span className="seat-avatar" style={{ background: seat.color }}>{seat.name[0]?.toUpperCase()}</span>
          <span className="seat-name">{seat.name}<small>{seat.id === snapshot.hostId ? 'Host' : 'Player'}</small></span>
          <strong className={seat.ready ? 'ready' : ''}>{!seat.connected ? 'Offline' : seat.ready ? 'Ready' : 'Waiting'}</strong>
          {isHost && !seat.connected && <button className="small-button" onClick={() => send({ type: 'removeSeat', playerId: seat.id })}>Remove</button>}
        </div>)}
        {Array.from({ length: seatLimit - snapshot.seats.length }, (_, index) =>
          <div className="seat empty-seat" key={index}><span className="empty-avatar"><Plus/></span><span className="seat-name">Open seat<small>Waiting for a player</small></span></div>)}</div>
        <button className="btn-secondary invite-button" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>Copy invite link<Copy/></button>
        <div className="lobby-heading map-heading"><h2>Map</h2></div>
        <div className="map-picker">{snapshot.maps.filter(candidate => !snapshot.expansion ? !candidate.expansions.length
          : scenarioMap ? candidate.scenario === snapshot.scenario : !candidate.expansions.length && Math.max(...candidate.supportedPlayers) <= (expansion?.maxPlayers ?? GAME_RULES.maxPlayers)).map(candidate => <button key={candidate.id} disabled={!isHost}
          className={snapshot.mapId === candidate.id ? 'active' : ''}
          onClick={() => send({ type: 'configure', mapId: candidate.id, seed: snapshot.seed })}>
          <span className="map-medallion"><Hexagon/></span><span className="map-text"><strong>{candidate.name}</strong><small>{candidate.description}</small></span>
        </button>)}</div>
        {snapshot.mapId === 'random' && <label className="seed-label">Map seed<input disabled={!isHost}
          type="number" min="1" value={chosenSeed} onChange={event => setChosenSeed(event.target.value)}
          onBlur={() => send({ type: 'configure', mapId: snapshot.mapId, seed: Number(chosenSeed) })}/></label>}
        {snapshot.expansions.length > 0 && <label className="seed-label">Expansion<select disabled={!isHost}
          value={snapshot.expansion ? `${snapshot.expansion}:${snapshot.scenario}` : ''}
          onChange={event => {
            const [expansion, scenario] = event.target.value.split(':');
            send({ type: 'configure', mapId: snapshot.mapId, seed: snapshot.seed, expansion: expansion || null, scenario });
          }}>
          <option value="">Base game</option>
          {snapshot.expansions.flatMap(entry => entry.scenarios.map(scenario =>
            <option key={`${entry.id}:${scenario}`} value={`${entry.id}:${scenario}`}>{snapshot.maps.find(m => m.expansions.includes(entry.id) && m.scenario === scenario)?.name ? `${entry.name}: ${snapshot.maps.find(m => m.expansions.includes(entry.id) && m.scenario === scenario)!.name}` : entry.name}</option>))}
        </select></label>}
        <label className="seed-label">Turn timer<select disabled={!isHost} value={timerPreset(snapshot)}
          onChange={event => send({ type: 'configure', mapId: snapshot.mapId, seed: snapshot.seed,
            timers: TIMER_PRESETS[event.target.value as keyof typeof TIMER_PRESETS] })}>
          {(Object.keys(TIMER_PRESETS) as (keyof typeof TIMER_PRESETS)[]).map(key => <option key={key} value={key}>{TIMER_LABELS[key]}</option>)}
        </select></label>
        <div className="lobby-requirement" role="status">
          <strong>{playersNeeded > 0 ? `Waiting for ${playersNeeded} more ${playersNeeded === 1 ? 'player' : 'players'}`
            : !everyoneReady ? 'Waiting for everyone to ready up' : 'The table is ready'}</strong>
          <span>{Math.min(...(map?.supportedPlayers ?? [GAME_RULES.minPlayers]))}–{seatLimit} players are needed to start</span>
        </div>
        <div className="lobby-buttons">
          <button className="btn-secondary lobby-ready" onClick={() =>
            send({ type: 'ready', value: !currentSeat?.ready })}>
            {currentSeat?.ready ? 'Cancel ready' : COPY.ready}
          </button>
          {isHost && <button className="btn-primary lobby-start" disabled={!canStart}
            onClick={() => send({ type: 'start' })}>Start game<ArrowRight/></button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <Chat snapshot={snapshot} send={send}/>
      </section>
    </div>
  </main>;
}
