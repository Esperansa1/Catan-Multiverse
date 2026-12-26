import { useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, Pencil, Plus } from 'lucide-react';
import { GAME_RULES, HOUSE_RULES as HOUSE_RULE_LIMITS, SETTING_LIMITS, TURN_TIMER_SECONDS, type LobbySettings } from '@hex/rules';
import { paintOf } from './art';
import { Chat } from './Chat';
import { COPY, HOUSE_RULE_ASSETS, MODE_ASSETS, NAME_MAX } from './constants';
import { MapPreview } from './MapPreview';
import type { Snapshot } from './types';

const inviteUrl = (id: string) => `${location.origin}${location.pathname}?room=${id}`;
/** The two base-game modes: the classic island for 3–4 and the grand island for 5–6. */
const BASE_MODES = [
  { id: 'base', name: 'Base game', players: GAME_RULES.minPlayers },
  { id: 'base56', name: 'Base 5–6', players: GAME_RULES.pairedFromPlayers }
] as const;
const HOUSE_RULES = [
  { id: 'friendlyRobber', name: 'Friendly robber', detail: `The robber skips hexes next to anyone with ${HOUSE_RULE_LIMITS.friendlyRobberMaxPoints} points or fewer` },
  { id: 'balancedDice', name: 'Balanced dice', detail: 'Rolls come from a shuffled deck of all 36 dice results' },
  { id: 'hideBank', name: 'Hide bank cards', detail: 'Players see only whether a bank pile is empty' }
] as const;
/** Outlined like the points on an islet's flag, to read on every seat colour. */
const INITIAL = { color: '#fff', WebkitTextStroke: '3px #1d1207', paintOrder: 'stroke' } as const;
const range = (players: number[]) => players.length > 1 ? `${Math.min(...players)}–${Math.max(...players)} players` : `${players[0]} players`;
const timerLabel = (ms: number) => ms ? `${Math.round(ms / 1000)} s` : 'Off';

interface Props { snapshot: Snapshot; isHost: boolean; error: string; send: (command: object) => void }

export function Lobby({ snapshot, isHost, error, send }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const configure = (change: object) => send({ type: 'configure', ...change });
  const setting = (change: Partial<LobbySettings> | { targetScore: null }) => configure({ settings: change });
  const currentSeat = snapshot.seats.find(seat => seat.id === snapshot.viewerId);
  const everyoneReady = snapshot.seats.every(seat => seat.ready);
  const map = snapshot.maps.find(candidate => candidate.id === snapshot.mapId);
  const supported = map?.supportedPlayers ?? [GAME_RULES.minPlayers];
  const seatLimit = Math.min(GAME_RULES.maxPlayers, snapshot.maxPlayers);
  const playersNeeded = Math.max(0, Math.min(...supported) - snapshot.seats.length);
  const canStart = isHost && playersNeeded === 0 && everyoneReady;
  const baseMaps = snapshot.maps.filter(candidate => !candidate.expansions.length);
  const baseMap = (players: number) => baseMaps.find(candidate => candidate.supportedPlayers.includes(players));
  const mode = snapshot.expansion ?? (supported.includes(GAME_RULES.pairedFromPlayers) ? 'base56' : 'base');
  const modes = [
    ...BASE_MODES.filter(m => baseMap(m.players)).map(m => ({ id: m.id, name: m.name, players: baseMap(m.players)!.supportedPlayers,
      choose: () => configure({ expansion: null, mapId: baseMap(m.players)!.id }) })),
    ...snapshot.expansions.map(entry => ({ id: entry.id as string, name: entry.name, players: [GAME_RULES.minPlayers, entry.maxPlayers ?? GAME_RULES.maxPlayers],
      choose: () => configure({ expansion: entry.id, scenario: entry.scenarios[0] }) }))
  ];
  const expansion = snapshot.expansions.find(entry => entry.id === snapshot.expansion);
  const scenarioMaps = expansion?.scenarios.flatMap(scenario => snapshot.maps.filter(m => m.expansions.includes(expansion.id) && m.scenario === scenario)) ?? [];
  // Scenario maps pick the scenario; an expansion without them (Cities & Knights) plays on the base islands.
  const mapTiles = scenarioMaps.length
    ? scenarioMaps.map(m => ({ map: m, active: m.scenario === snapshot.scenario, choose: () => configure({ expansion: expansion!.id, scenario: m.scenario }) }))
    : (expansion ? baseMaps.filter(m => Math.max(...m.supportedPlayers) <= (expansion.maxPlayers ?? GAME_RULES.maxPlayers)) : baseMaps.filter(m => m.id === snapshot.mapId))
      .map(m => ({ map: m, active: m.id === snapshot.mapId, choose: () => configure({ mapId: m.id }) }));
  const turnStep = TURN_TIMER_SECONDS.findIndex(seconds => seconds * 1000 === snapshot.timers.turnMs);
  const fewer = supported[supported.indexOf(snapshot.maxPlayers) - 1];
  const more = supported[supported.indexOf(snapshot.maxPlayers) + 1];
  const target = snapshot.settings.targetScore ?? snapshot.defaultTarget;
  const copy = () => { navigator.clipboard?.writeText(inviteUrl(snapshot.roomId)); setCopied(true); };

  return <main className="lobby-screen">
    <header className="lobby-top"><div className="lobby-brand wordmark">Hex Harbor</div><div className="lobby-room"><span>Private room</span><strong>{snapshot.roomId}</strong></div></header>
    <div className="lobby-grid">
      <section className="lobby-column lobby-players" aria-label="Players">
        <div className="lobby-heading"><h2>Players</h2><small>{snapshot.seats.length}/{seatLimit}</small></div>
        <div className="seat-list">{snapshot.seats.map(seat => <div className="seat" key={seat.id}>
          <span className="seat-avatar" style={{ background: paintOf(snapshot.seats, seat.id), ...INITIAL }}>{seat.name[0]?.toUpperCase()}</span>
          {renaming !== null && seat.id === snapshot.viewerId
            ? <form className="rename-form" onSubmit={event => { event.preventDefault(); if (renaming.trim()) send({ type: 'rename', name: renaming }); setRenaming(null); }}>
              <input aria-label="Your name" autoFocus maxLength={NAME_MAX} value={renaming} onChange={event => setRenaming(event.target.value)}
                onKeyDown={event => { if (event.key === 'Escape') setRenaming(null); }}/>
              <button className="icon-button" type="submit" aria-label="Save name" disabled={!renaming.trim()}><Check/></button>
            </form>
            : <span className="seat-name">{seat.name}<small>{seat.id === snapshot.hostId ? 'Host' : 'Player'}{seat.id === snapshot.viewerId ? ' · you' : ''}</small></span>}
          {seat.id === snapshot.viewerId && renaming === null &&
            <button className="icon-button" aria-label="Rename" onClick={() => setRenaming(seat.name)}><Pencil/></button>}
          <strong className={seat.ready ? 'ready' : ''}>{!seat.connected ? 'Offline' : seat.ready ? 'Ready' : 'Waiting'}</strong>
          {isHost && !seat.connected && <button className="small-button" onClick={() => send({ type: 'removeSeat', playerId: seat.id })}>Remove</button>}
        </div>)}
        {Array.from({ length: Math.max(0, seatLimit - snapshot.seats.length) }, (_, index) =>
          <div className="seat empty-seat" key={index}><span className="empty-avatar"><Plus/></span><span className="seat-name">Open seat<small>Waiting for a player</small></span></div>)}</div>
      </section>

      <section className="lobby-column lobby-setup" aria-label="Game setup">
        <div className="lobby-setup-body scroll">
          <div className="lobby-section">
            <h2>Invite</h2>
            <div className="invite-row">
              <input readOnly aria-label="Invite link" value={inviteUrl(snapshot.roomId)} onFocus={event => event.target.select()}/>
              <button className="btn-secondary" aria-label="Copy invite link" onClick={copy}>{copied ? 'Copied' : 'Copy'}{copied ? <Check/> : <Copy/>}</button>
            </div>
          </div>

          <div className="lobby-section">
            <h2>Game mode</h2>
            <div className="tile-grid mode-tiles" role="group" aria-label="Game mode">{modes.map(m =>
              <button key={m.id} data-mode={m.id} className={`lobby-tile ${mode === m.id ? 'active' : ''}`} aria-pressed={mode === m.id} disabled={!isHost} onClick={m.choose}>
                <img src={MODE_ASSETS[m.id]} alt=""/><strong>{m.name}</strong><small>{range(m.players)}</small>
              </button>)}</div>
          </div>

          <div className="lobby-section">
            <h2>Map</h2>
            <div className="tile-grid map-tiles" role="group" aria-label="Map">{mapTiles.map(({ map: m, active, choose }) =>
              <button key={m.id} data-map={m.id} data-scenario={m.scenario} className={`lobby-tile map-tile ${active ? 'active' : ''}`} aria-pressed={active} disabled={!isHost} onClick={choose} title={m.description}>
                <MapPreview mapId={m.id} players={active ? snapshot.maxPlayers : Math.max(...m.supportedPlayers)}/>
                <strong>{m.name}</strong><small>{range(m.supportedPlayers)}</small>
              </button>)}</div>
            <p className="lobby-note">{map?.fixedSeed === undefined ? 'Terrain and numbers are dealt fresh at the start of every game.' : 'This scenario uses the layout from its rulebook.'}</p>
          </div>

          <div className="lobby-section">
            <h2>House rules <small>Optional variants, not from the rulebook</small></h2>
            <div className="tile-grid rule-tiles" role="group" aria-label="House rules">{HOUSE_RULES.map(rule => {
              const on = snapshot.settings[rule.id];
              return <button key={rule.id} className={`lobby-tile rule-tile ${on ? 'active' : ''}`} aria-pressed={on} disabled={!isHost}
                onClick={() => configure({ toggleRule: rule.id })}>
                <img src={HOUSE_RULE_ASSETS[rule.id]} alt=""/><strong>{rule.name}</strong><small>{rule.detail}</small><em>{on ? 'On' : 'Off'}</em>
              </button>;
            })}</div>
          </div>

          <div className="lobby-section">
            <h2>Advanced settings</h2>
            <div className="settings-grid">
              <div className="setting-row"><span>Turn timer</span>
                <div className="stepper" role="group" aria-label="Turn timer">
                  <button aria-label="Shorter turn timer" disabled={!isHost || turnStep === 0} onClick={() => configure({ timerStep: -1 })}><ChevronLeft/></button>
                  <span className="setting-value">{timerLabel(snapshot.timers.turnMs)}</span>
                  <button aria-label="Longer turn timer" disabled={!isHost || turnStep === TURN_TIMER_SECONDS.length - 1} onClick={() => configure({ timerStep: 1 })}><ChevronRight/></button>
                </div></div>
              <div className="setting-row"><span>Max players</span>
                <div className="stepper" role="group" aria-label="Max players">
                  <button aria-label="Fewer players" disabled={!isHost || fewer === undefined || fewer < snapshot.seats.length} onClick={() => configure({ maxPlayersStep: -1 })}><ChevronLeft/></button>
                  <span className="setting-value">{snapshot.maxPlayers}</span>
                  <button aria-label="More players" disabled={!isHost || more === undefined} onClick={() => configure({ maxPlayersStep: 1 })}><ChevronRight/></button>
                </div></div>
              <label className="setting-row"><span>Points to win <span className="setting-value">{target}</span></span>
                <input type="range" aria-label="Points to win" disabled={!isHost} min={SETTING_LIMITS.targetScore.min} max={SETTING_LIMITS.targetScore.max} value={target}
                  onChange={event => setting({ targetScore: Number(event.target.value) })}/></label>
              <label className="setting-row"><span>Card discard limit <span className="setting-value">{snapshot.settings.discardLimit}</span></span>
                <input type="range" aria-label="Card discard limit" disabled={!isHost} min={SETTING_LIMITS.discardLimit.min} max={SETTING_LIMITS.discardLimit.max} value={snapshot.settings.discardLimit}
                  onChange={event => setting({ discardLimit: Number(event.target.value) })}/></label>
              <p className="lobby-note">On a 7, anyone holding more than {snapshot.settings.discardLimit} cards discards half.{!isHost && ' Only the host can change the setup.'}</p>
            </div>
          </div>
        </div>

        <footer className="lobby-footer">
          <div className="lobby-requirement" role="status">
            <strong>{playersNeeded > 0 ? `Waiting for ${playersNeeded} more ${playersNeeded === 1 ? 'player' : 'players'}`
              : !everyoneReady ? 'Waiting for everyone to ready up' : 'The table is ready'}</strong>
            <span>{range(supported.filter(n => n <= seatLimit))} needed to start</span>
          </div>
          <div className="lobby-buttons">
            <button className="btn-secondary lobby-ready" onClick={() => send({ type: 'ready', value: !currentSeat?.ready })}>
              {currentSeat?.ready ? 'Cancel ready' : COPY.ready}
            </button>
            {isHost && <button className="btn-primary lobby-start" disabled={!canStart} onClick={() => send({ type: 'start' })}>Start game<ArrowRight/></button>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </footer>
      </section>

      <section className="lobby-column lobby-chat" aria-label="Chat"><Chat snapshot={snapshot} send={send}/></section>
    </div>
  </main>;
}
