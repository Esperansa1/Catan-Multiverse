import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, LogOut, Pencil, Plus } from 'lucide-react';
import { GAME_RULES, HOUSE_RULES as HOUSE_RULE_LIMITS, SETTING_LIMITS, TURN_TIMER_SECONDS, type LobbySettings } from '@hex/rules';
import { BoardImage, paintOf, seatOf } from './art';
import { Chat } from './Chat';
import { copyText } from './copyText';
import { COPY, HOUSE_RULE_ASSETS, MODE_ASSETS, MODE_DETAILS, NAME_MAX, TERRAIN_ASSETS } from './constants';
import { MapPreview } from './MapPreview';
import { SKIN_KINDS, gameKinds, isOwn, playerKinds, skinArt, skinIds, skinsOf, type SkinKind } from './skins';
import { IsletPicture, Palm } from './voyage';
import type { Seat, Snapshot } from './types';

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
/** The voyage: one decision per stop. */
const STOPS = [
  { id: 'game', title: 'Game', question: 'Which game are you playing?' },
  { id: 'map', title: 'Map', question: 'Where do you land?' },
  { id: 'rules', title: 'Rules', question: 'What are the rules?' },
  { id: 'looks', title: 'Looks', question: 'How does the table look?' },
  { id: 'crew', title: 'Crew', question: 'Who is on board?' }
] as const;
type Stop = typeof STOPS[number]['id'];
/** Outlined like the points on an islet's flag, to read on every seat colour. */
const INITIAL = { color: '#fff', WebkitTextStroke: '3px #1d1207', paintOrder: 'stroke' } as const;
const range = (players: number[]) => players.length > 1 ? `${Math.min(...players)}–${Math.max(...players)} players` : `${players[0]} players`;
const timerLabel = (ms: number) => ms ? `${Math.round(ms / 1000)} s` : 'Off';
const seatStatus = (seat: Seat) => !seat.connected ? 'Offline' : seat.ready ? 'Ready' : 'Waiting';
/** More names than this do not fit on the sign. */
const NAMES_MAX = 3, LOOKS_MAX = 2;
const listNames = new Intl.ListFormat('en');

interface Props { snapshot: Snapshot; isHost: boolean; error: string; send: (command: object) => void; leave: () => void }

export function Lobby({ snapshot, isHost, error, send, leave }: Props) {
  // A guest has nothing to set up, so they start with the crew.
  const [stop, setStop] = useState<Stop>(isHost ? 'game' : 'crew');
  const [openKind, setOpenKind] = useState<SkinKind>(isHost ? 'robber' : 'settlement');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const sailTo = (next: Stop) => { flushSync(() => setStop(next)); heading.current?.focus(); };
  const configure = (change: object) => send({ type: 'configure', ...change });
  const setting = (change: { [K in keyof LobbySettings]?: Partial<LobbySettings[K]> }) => configure({ settings: change });
  const { seats, viewerId, settings } = snapshot;
  const currentSeat = seats.find(seat => seat.id === viewerId);
  const map = snapshot.maps.find(candidate => candidate.id === snapshot.mapId);
  const supported = map?.supportedPlayers ?? [GAME_RULES.minPlayers];
  const seatLimit = Math.min(GAME_RULES.maxPlayers, snapshot.maxPlayers);
  const playersNeeded = Math.max(0, Math.min(...supported) - seats.length);
  const waiting = seats.filter(seat => !seat.ready);
  const canStart = isHost && playersNeeded === 0 && !waiting.length;
  const baseMaps = snapshot.maps.filter(candidate => !candidate.expansions.length);
  const baseMap = (players: number) => baseMaps.find(candidate => candidate.supportedPlayers.includes(players));
  const mode = snapshot.expansion ?? (supported.includes(GAME_RULES.pairedFromPlayers) ? 'base56' : 'base');
  const modes = [
    ...BASE_MODES.filter(m => baseMap(m.players)).map(m => ({ id: m.id as string, name: m.name as string, players: baseMap(m.players)!.supportedPlayers,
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
  const target = settings.targetScore ?? snapshot.defaultTarget;
  // The host dresses what belongs to the game, and everyone their own pieces.
  const inGame = (id: SkinKind) => SKIN_KINDS[id].used(snapshot.expansion, snapshot.scenario);
  const lookKinds = [{ title: 'For the whole table', kinds: gameKinds.filter(inGame) as SkinKind[] }, { title: 'Only yours', kinds: playerKinds.filter(inGame) as SkinKind[] }].filter(group => group.kinds.length);
  const kinds = lookKinds.flatMap(group => group.kinds), kind = kinds.includes(openKind) ? openKind : kinds[0]!;
  const chosen = { ...settings.skins, ...skinsOf(seats, viewerId) }, mySeat = seatOf(seats, viewerId), dress = (id: string) => isOwn(kind) ? send({ type: 'dress', skins: { [kind]: id } }) : setting({ skins: { [kind]: id } });
  const skinName = (id: SkinKind) => SKIN_KINDS[id].skins[chosen[id]]!.name, changed = kinds.filter(id => chosen[id] !== 'classic');
  const credits = Object.values(SKIN_KINDS[kind].skins).filter(skin => skin.after);
  const copy = async () => setCopied(await copyText(inviteUrl(snapshot.roomId)));

  const index = STOPS.findIndex(({ id }) => id === stop), next = STOPS[index + 1];
  const rulesOn = HOUSE_RULES.filter(rule => settings[rule.id]);
  const houseGap = Math.min(1, 2.8 / seats.length);
  const signs: Record<Stop, { value: string; picture: ReactNode }> = {
    game: { value: modes.find(m => m.id === mode)?.name ?? '', picture: <BoardImage href={MODE_ASSETS[mode]!} x={-.6} y={-.4} size={1.1}/> },
    map: { value: map?.name ?? '', picture: <><Palm x={-.8} y={.1} size={.8}/><BoardImage href={TERRAIN_ASSETS.lumber!} x={.4} y={-.3} size={1}/></> },
    rules: { value: `${!rulesOn.length ? 'No house rules' : rulesOn.length === 1 ? rulesOn[0]!.name : `${rulesOn.length} house rules`} · ${target} points`,
      picture: <><BoardImage href={HOUSE_RULE_ASSETS.friendlyRobber} x={-.75} y={-.35} size={.95}/><BoardImage href={HOUSE_RULE_ASSETS.balancedDice} x={.35} y={-.25} size={.75}/></> },
    looks: { value: changed.length > LOOKS_MAX ? `${changed.length} new looks` : changed.map(skinName).join(', ') || 'Classic',
      picture: <><BoardImage href={skinArt(kinds[0]!, chosen[kinds[0]!], mySeat)} x={-.65} y={-.35} size={1}/><BoardImage href={skinArt('settlement', chosen.settlement, mySeat)} x={.45} y={-.2} size={.8}/></> },
    crew: { value: `${seats.length} of ${seatLimit} aboard, ${seats.length - waiting.length} ready`,
      picture: seats.map((seat, i) => <BoardImage key={seat.id} href={skinArt('settlement', seat.skins.settlement, seatOf(seats, seat.id))} x={(i - (seats.length - 1) / 2) * houseGap} y={-.25} size={.85 * Math.max(.7, houseGap)}/>) }
  };
  const requirement = <p className="lobby-requirement" role="status">{
    playersNeeded > 0 ? `Waiting for ${playersNeeded} more ${playersNeeded === 1 ? 'player' : 'players'}`
      : waiting.length ? `Waiting for ${waiting.length > NAMES_MAX ? `${waiting.length} players` : listNames.format(waiting.map(seat => seat.id === viewerId ? 'you' : seat.name))} to get ready`
        : isHost ? 'Everyone is ready' : 'Everyone is ready. The host starts the game.'}</p>;
  const avatar = (seat: Seat) => <span className="seat-avatar" style={{ background: paintOf(seats, seat.id), ...INITIAL }}>{seat.name[0]?.toUpperCase()}</span>;
  const latest = snapshot.chat.at(-1);

  const stops: Record<Stop, ReactNode> = {
    game: <div className="stop-cards mode-cards" role="group" aria-label="Game mode">{modes.map(m =>
      <button key={m.id} data-mode={m.id} className="stop-card paper" aria-pressed={mode === m.id} disabled={!isHost} onClick={m.choose}>
        <img src={MODE_ASSETS[m.id]} alt=""/><strong>{m.name}</strong><span>{MODE_DETAILS[m.id]}</span><small>{range(m.players)}</small>
      </button>)}</div>,
    map: <>
      <div className="stop-cards map-cards" role="group" aria-label="Map">{mapTiles.map(({ map: m, active, choose }) =>
        <button key={m.id} data-map={m.id} data-scenario={m.scenario} className="stop-card paper" aria-pressed={active} disabled={!isHost} onClick={choose}>
          <MapPreview mapId={m.id} players={active ? snapshot.maxPlayers : Math.max(...m.supportedPlayers)} robber={active && kinds.includes('robber') ? skinArt('robber', settings.skins.robber) : undefined}/>
          <strong>{m.name}</strong><span>{m.description}</span><small>{range(m.supportedPlayers)}</small>
        </button>)}</div>
      <p className="stop-note">{map?.fixedSeed === undefined ? 'Terrain and numbers are dealt fresh at the start of every game.' : 'This scenario uses the layout from its rulebook.'}</p>
    </>,
    rules: <>
      <div className="stop-cards rule-cards" role="group" aria-label="House rules">{HOUSE_RULES.map(rule =>
        <button key={rule.id} className="stop-card paper" aria-pressed={settings[rule.id]} disabled={!isHost} onClick={() => configure({ toggleRule: rule.id })}>
          <img src={HOUSE_RULE_ASSETS[rule.id]} alt=""/><strong>{rule.name}</strong><span>{rule.detail}</span><small>{settings[rule.id] ? 'On' : 'Off'}</small>
        </button>)}</div>
      <p className="stop-note">House rules are optional variants, not from the rulebook.</p>
      <div className="settings-grid paper">
        <div className="setting-row"><span>Turn timer</span>
          <div className="stepper" role="group" aria-label="Turn timer">
            <button aria-label="Shorter turn timer" disabled={!isHost || turnStep === 0} onClick={() => configure({ timerStep: -1 })}><ChevronLeft/></button>
            <span className="setting-value">{timerLabel(snapshot.timers.turnMs)}</span>
            <button aria-label="Longer turn timer" disabled={!isHost || turnStep === TURN_TIMER_SECONDS.length - 1} onClick={() => configure({ timerStep: 1 })}><ChevronRight/></button>
          </div></div>
        <div className="setting-row"><span>Max players</span>
          <div className="stepper" role="group" aria-label="Max players">
            <button aria-label="Fewer players" disabled={!isHost || fewer === undefined || fewer < seats.length} onClick={() => configure({ maxPlayersStep: -1 })}><ChevronLeft/></button>
            <span className="setting-value">{snapshot.maxPlayers}</span>
            <button aria-label="More players" disabled={!isHost || more === undefined} onClick={() => configure({ maxPlayersStep: 1 })}><ChevronRight/></button>
          </div></div>
        <label className="setting-row"><span>Points to win <span className="setting-value">{target}</span></span>
          <input type="range" aria-label="Points to win" disabled={!isHost} min={SETTING_LIMITS.targetScore.min} max={SETTING_LIMITS.targetScore.max} value={target}
            onChange={event => setting({ targetScore: Number(event.target.value) })}/></label>
        <label className="setting-row"><span>Card discard limit <span className="setting-value">{settings.discardLimit}</span></span>
          <input type="range" aria-label="Card discard limit" disabled={!isHost} min={SETTING_LIMITS.discardLimit.min} max={SETTING_LIMITS.discardLimit.max} value={settings.discardLimit}
            onChange={event => setting({ discardLimit: Number(event.target.value) })}/></label>
        <small>On a 7, anyone holding more than {settings.discardLimit} cards discards half.</small>
      </div>
    </>,
    looks: <div className="looks">
      <div className="look-kinds paper">{lookKinds.map(({ title, kinds }) => <div key={title} role="group" aria-label={title}><h2>{title}</h2>{kinds.map(id =>
        <button key={id} data-kind={id} aria-pressed={kind === id} onClick={() => setOpenKind(id)}>
          <img src={skinArt(id, chosen[id], mySeat)} alt=""/><span><strong>{SKIN_KINDS[id].name}</strong><small>{skinName(id)}</small></span>
        </button>)}</div>)}</div>
      <div>
        <div className="stop-cards skin-cards" data-kind={kind} role="group" aria-label={SKIN_KINDS[kind].name}>{skinIds(kind).map(id =>
          <button key={id} data-skin={id} className="stop-card paper" aria-pressed={chosen[kind] === id} disabled={!isOwn(kind) && !isHost} onClick={() => dress(id)}>
            <img src={skinArt(kind, id, mySeat)} alt=""/><strong>{SKIN_KINDS[kind].skins[id]!.name}</strong>
          </button>)}</div>
        <p className="stop-note">{isOwn(kind) ? 'Only your pieces look like this, in your colour, and everyone at the table sees it.' : `${isHost ? 'You choose' : 'The host chooses'} this for the whole table.`} Looks change no rule.</p>
        {credits.length > 0 && <details className="stop-note"><summary>Who made these models</summary>
          {credits.map(({ name, after }) => <p key={name}>{name}: changed from <a href={after!.url} target="_blank" rel="noreferrer">{after!.title}</a> by {after!.author}, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a></p>)}
        </details>}
      </div>
    </div>,
    crew: <div className="crew">
      <section className="paper crew-players" aria-label="Players">
        <div className="lobby-heading"><h2>Players</h2><small>{seats.length}/{seatLimit}</small></div>
        <div className="seat-list scroll">{seats.map(seat => <div className="seat" key={seat.id}>
          {avatar(seat)}
          {renaming !== null && seat.id === viewerId
            ? <form className="rename-form" onSubmit={event => { event.preventDefault(); if (renaming.trim()) send({ type: 'rename', name: renaming }); setRenaming(null); }}>
              <input aria-label="Your name" autoFocus maxLength={NAME_MAX} value={renaming} onChange={event => setRenaming(event.target.value)}
                onKeyDown={event => { if (event.key === 'Escape') setRenaming(null); }}/>
              <button className="icon-button" type="submit" aria-label="Save name" disabled={!renaming.trim()}><Check/></button>
            </form>
            : <span className="seat-name">{seat.name}<small>{seat.id === snapshot.hostId ? 'Host' : 'Player'}{seat.id === viewerId ? ' · you' : ''}</small></span>}
          {seat.id === viewerId && renaming === null &&
            <button className="icon-button" aria-label="Rename" onClick={() => setRenaming(seat.name)}><Pencil/></button>}
          <strong className={seat.ready ? 'ready' : ''}>{seatStatus(seat)}</strong>
          {isHost && !seat.connected && <button className="small-button" onClick={() => send({ type: 'removeSeat', playerId: seat.id })}>Remove</button>}
        </div>)}
        {Array.from({ length: Math.max(0, seatLimit - seats.length) }, (_, i) =>
          <div className="seat empty-seat" key={i}><span className="empty-avatar"><Plus/></span><span className="seat-name">Open seat<small>Waiting for a player</small></span></div>)}</div>
        <input className="invite-link" readOnly aria-label="Invite link" value={inviteUrl(snapshot.roomId)} onFocus={event => event.target.select()}/>
      </section>
      <section className="paper crew-chat" aria-label="Chat"><Chat snapshot={snapshot} send={send}/></section>
    </div>
  };

  return <main className="lobby-screen voyage">
    <div className="wordmark lobby-brand">OrCatan</div>
    <nav className="route" aria-label="Game setup" style={{ '--at': index } as CSSProperties}>
      <svg className="voyage-line" viewBox="0 0 100 500" preserveAspectRatio="none" aria-hidden="true"><path d="M50 50C120 90 120 110 50 150S-20 210 50 250S120 310 50 350S-20 410 50 450"/></svg>
      {STOPS.map(({ id, title }, i) => <button key={id} className="route-stop" aria-label={`${i + 1}. ${title}`} aria-description={signs[id].value}
        aria-current={id === stop ? 'step' : undefined} onClick={() => sailTo(id)}>
        <IsletPicture current={id === stop}>{signs[id].picture}</IsletPicture>
        <span className="voyage-sign"><strong>{i + 1}. {title}</strong><small>{signs[id].value}</small></span>
      </button>)}
      <img className="route-ship" src={skinArt('ship', chosen.ship, mySeat, 'rising')} alt=""/>
    </nav>
    <header className="stop-head">
      <h1 ref={heading} tabIndex={-1}>{STOPS[index]!.question}</h1>
      {!isHost && stop !== 'crew' && stop !== 'looks' && <small>Only the host can change this.</small>}
      <div className="lobby-room"><span>Room</span><strong>{snapshot.roomId}</strong>
        <button className="btn-secondary" aria-label="Copy invite link" onClick={copy}>{copied ? 'Copied' : 'Copy link'}{copied ? <Check/> : <Copy/>}</button>
        <button className="btn-secondary" onClick={leave}>Leave<LogOut/></button></div>
    </header>
    <div className="stop scroll" key={stop}>{stops[stop]}</div>
    <footer className="lobby-bar">
      {stop === 'crew' ? requirement : <div className="bar-crew">
        <ul aria-label="Crew">{seats.map(seat => <li key={seat.id}>{avatar(seat)}<span>{seat.name}<small className={seat.ready ? 'ready' : ''}>{seatStatus(seat)}</small></span></li>)}</ul>
        <p>{latest && <><b>{seats.find(seat => seat.id === latest.from)?.name ?? 'Player'}</b> {latest.text}</>}</p>
        <button className="link-button" onClick={() => sailTo('crew')}>Open chat</button>
      </div>}
      <div className="lobby-actions">
        <div className="lobby-buttons">
          <button className="btn-secondary" onClick={() => send({ type: 'ready', value: !currentSeat?.ready })}>{currentSeat?.ready ? 'Cancel ready' : COPY.ready}</button>
          {isHost && (canStart || !next) ? <button className="btn-primary" disabled={!canStart} onClick={() => send({ type: 'start' })}>Start game<ArrowRight/></button>
            : next && <button className="btn-primary" onClick={() => sailTo(next.id)}>Next stop: {next.title}<ArrowRight/></button>}
        </div>
        {stop !== 'crew' && requirement}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </footer>
  </main>;
}
