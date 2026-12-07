import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { Client, Room } from '@colyseus/sdk';
import {
  Action, COST, createBoard, GAME_RULES, GameState, Hand, MAPS, RESOURCES, Resource,
  emptyHand, sumHand
} from '@hex/rules';
import { Board } from './Board';
import { BUILD_ASSETS, BUILD_COST_LABELS, COPY, DEVELOPMENT_ASSETS, DICE_ASSETS, GAME_ART, RESOURCE_ASSETS, RESOURCE_LABELS, SERVER_URL } from './constants';
import { playSound, setSoundEnabled, soundEnabled, type SoundCue } from './sound';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronRight,
  ChevronUp, Copy, Hexagon, LocateFixed, LogIn, Minus, Plus, Ship, X
} from 'lucide-react';
import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import './style.css';

interface Seat { id: string; name: string; color: string; connected: boolean; ready: boolean }
type VisibleGame = Omit<GameState, 'players' | 'deck'> & {
  developmentRemaining: number;
  roadLengths: Record<string, number>;
  players: (GameState['players'][number] & { resourceCount?: number; developmentCount?: number })[];
  legal: { settlements: string[]; roads: string[]; cities: string[] };
};
interface Snapshot {
  roomId: string; viewerId: string; hostId: string; seats: Seat[]; sandbox: boolean;
  mapId: string; seed: number; maps: typeof MAPS; replacementSeat?: string; game?: VisibleGame;
}
type BuildMode = 'settlement' | 'road' | 'city' | 'robber' | null;
type DevelopmentChoice = 'monopoly' | 'yearPlenty';
type MenuPanel = 'home' | 'host' | 'join' | 'rules';
type ConnectionMode = 'create' | 'join' | 'reconnect' | 'sandbox';
const STORAGE = { name: 'hex-harbor:name', token: (id: string) => `hex-harbor:${id}` };
const MENU_PREVIEW = { mapId: 'beginner', seed: 1 } as const;
const MENU_BOARD = createBoard(MENU_PREVIEW.mapId, MENU_PREVIEW.seed);
const client = new Client(SERVER_URL);
const queryRoom = () => new URLSearchParams(location.search).get('room');
const inviteUrl = (id: string) => `${location.origin}?room=${id}`;
const CAMERA = { minZoom: .65, maxZoom: 2.5, zoomStep: 1.18, dragThreshold: 5 } as const;
const FLIGHT = { durationMs: 1050, staggerMs: 110, maxCardsPerEvent: 8 } as const;
const DICE_IDLE: readonly [number, number] = [1, GAME_RULES.diceSides];
const DEVELOPMENT_PICK_COUNT: Record<DevelopmentChoice, number> = { monopoly: 1, yearPlenty: 2 };
const DEVELOPMENT_PICK_TITLE: Record<DevelopmentChoice, string> = {
  monopoly: 'Monopoly · choose a resource', yearPlenty: 'Year of Plenty · choose two resources'
};
interface ResourceMotion {
  toPlayer: string; resource?: Resource; count: number; sourceHex?: string; sourcePlayer?: string;
}
interface FlyingCard {
  id: number; resource?: Resource; x: number; y: number; dx: number; dy: number;
  destination: string; delay: number;
}
interface PendingPlacement {
  kind: 'settlement' | 'road' | 'city' | 'robber'; id: string; x: number; y: number;
}
const center = (rect: DOMRect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

function HandEditor({ value, onChange }: { value: Hand; onChange: (value: Hand) => void }) {
  return <div className="hand-editor">{RESOURCES.map(resource => <label key={resource}>
    <img src={RESOURCE_ASSETS[resource]} alt=""/><span>{RESOURCE_LABELS[resource]}</span>
    <input aria-label={RESOURCE_LABELS[resource]} type="number" min="0" max={GAME_RULES.startingBankPerResource}
      value={value[resource]} onChange={event => onChange({
        ...value, [resource]: Math.max(0, Number(event.target.value) || 0)
      })}/>
  </label>)}</div>;
}

function PreviewIsland({ className = '' }: { className?: string }) {
  return <div className={`preview-island ${className}`} aria-hidden="true">
    <Board board={MENU_BOARD} players={[]} legal={{ settlements: [], roads: [], cities: [] }}
      mode={null} onVertex={() => {}} onEdge={() => {}} onHex={() => {}}/>
  </div>;
}

function App() {
  const [room, setRoom] = useState<Room>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [name, setName] = useState(localStorage.getItem(STORAGE.name) || '');
  const [roomCode, setRoomCode] = useState(queryRoom() || '');
  const [menuPanel, setMenuPanel] = useState<MenuPanel>(queryRoom() ? 'join' : 'home');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<BuildMode>(null);
  const [give, setGive] = useState<Hand>(emptyHand());
  const [receive, setReceive] = useState<Hand>(emptyHand());
  const [discard, setDiscard] = useState<Hand>(emptyHand());
  const [victim, setVictim] = useState('');
  const [developmentChoice, setDevelopmentChoice] = useState<DevelopmentChoice | null>(null);
  const [developmentPick, setDevelopmentPick] = useState<Resource[]>([]);
  const [chosenSeed, setChosenSeed] = useState('');
  const [tradeOpen, setTradeOpen] = useState(false);
  const [offerCollapsed, setOfferCollapsed] = useState(false);
  const [receiveAny, setReceiveAny] = useState(false);
  const [wildcardPayment, setWildcardPayment] = useState<Resource>('brick');
  const [audioOn, setAudioOn] = useState(soundEnabled());
  const [tableInfoOpen, setTableInfoOpen] = useState(false);
  const [pending, setPending] = useState<PendingPlacement | null>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef(camera);
  const cameraElement = useRef<HTMLDivElement>(null);
  const [flights, setFlights] = useState<FlyingCard[]>([]);
  const viewerIdRef = useRef('');
  const turnOwnerRef = useRef<string | undefined>(undefined);
  const nextFlightId = useRef(0);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const suppressBoardClick = useRef(false);
  const game = snapshot?.game;
  const self = game?.players.find(player => player.id === snapshot?.viewerId);
  const isTurn = game?.players[game.turn]?.id === snapshot?.viewerId;
  const isHost = snapshot?.hostId === snapshot?.viewerId;
  const paused = game?.players.some(player => !player.connected) ?? false;
  const opponents = game?.players.filter(player => player.id !== snapshot?.viewerId) ?? [];
  const currentOffer = game?.offers[0];
  const availableVictims = game && mode === 'robber'
    ? opponents.filter(player => (player.resourceCount ?? 0) > 0) : [];
  const send = (command: object) => room?.send('command', command);
  const act = (action: Action | object) => send({ type: 'action', action });
  const leaveSandbox = () => {
    void room?.leave();
    setRoom(undefined);
    setSnapshot(undefined);
    setMenuPanel('home');
    setTableInfoOpen(false);
    setTradeOpen(false);
    setPending(null);
    setMode(null);
    history.replaceState(null, '', location.pathname);
  };
  const bankRates = useMemo(() => {
    const ports = game && self ? [...self.settlements, ...self.cities].map(vertex => game.board.vertices[vertex]?.port) : [];
    return Object.fromEntries(RESOURCES.map(resource => [resource,
      ports.includes(resource) ? GAME_RULES.resourcePortRate
        : ports.includes('any') ? GAME_RULES.genericPortRate : GAME_RULES.defaultTradeRate
    ])) as Record<Resource, number>;
  }, [game, self]);
  const bankTrade = useMemo(() => {
    if (!game || !self || receiveAny) return null;
    const offered = RESOURCES.filter(resource => give[resource]);
    const requested = RESOURCES.filter(resource => receive[resource]);
    if (offered.length !== 1 || requested.length !== 1) return null;
    const from = offered[0]!, to = requested[0]!;
    const rate = bankRates[from];
    return from !== to && give[from] === rate && receive[to] === 1 && game.bank[to] > 0
      ? { give: from, receive: to, rate } : null;
  }, [game, self, give, receive, receiveAny, bankRates]);
  const canOffer = isTurn && sumHand(give) > 0 && RESOURCES.every(resource => give[resource] <= (self?.hand?.[resource] ?? 0))
    && (receiveAny || sumHand(receive) > 0);
  const submitTrade = (target: 'bank' | 'players') => {
    if (!canOffer || (target === 'bank' && !bankTrade)) return;
    if (target === 'bank' && bankTrade) act({ type: 'bankTrade', ...bankTrade });
    else act({ type: 'offerTrade', give, receive, receiveAny });
    setTradeOpen(false);
    setGive(emptyHand());
    setReceive(emptyHand());
    setReceiveAny(false);
  };

  async function connect(connectionMode: ConnectionMode) {
    setError('');
    try {
      const cleanName = name.trim() || 'Player';
      localStorage.setItem(STORAGE.name, cleanName);
      const id = roomCode.trim();
      const joined = connectionMode === 'create' || connectionMode === 'sandbox'
        ? await client.create('game', { name: cleanName, sandbox: connectionMode === 'sandbox' })
        : await client.joinById(id, {
          name: cleanName,
          ...(connectionMode === 'reconnect' ? { token: localStorage.getItem(STORAGE.token(id)) } : {})
        });
      setRoom(joined);
      setRoomCode(joined.roomId);
      history.replaceState(null, '', `?room=${joined.roomId}`);
      joined.onMessage('identity', (data: { token: string; roomId: string }) =>
        localStorage.setItem(STORAGE.token(data.roomId), data.token));
      joined.onMessage('snapshot', (data: Snapshot) => {
        viewerIdRef.current = data.viewerId;
        const turnOwner = data.game?.players[data.game.turn]?.id;
        if (turnOwner === data.viewerId && turnOwnerRef.current !== data.viewerId) playSound('turn');
        turnOwnerRef.current = turnOwner;
        setSnapshot(data);
        setChosenSeed(String(data.seed));
      });
      joined.onMessage('resourceMotion', (motions: ResourceMotion[]) => {
        requestAnimationFrame(() => {
          const created: FlyingCard[] = [];
          for (const motion of motions) {
            const source = motion.sourceHex
              ? document.querySelector(`[data-hex-id="${motion.sourceHex}"] > polygon`)
              : motion.sourcePlayer
                ? document.querySelector(`[data-player-hand="${motion.sourcePlayer}"]`)
                : document.querySelector(`[data-bank-resource="${motion.resource}"]`)
                  ?? document.querySelector('[data-bank]');
            const destinationSelector = motion.toPlayer === viewerIdRef.current && motion.resource
              ? `[data-self-resource="${motion.resource}"]`
              : `[data-player-hand="${motion.toPlayer}"]`;
            const destination = document.querySelector(destinationSelector);
            if (!source || !destination) continue;
            const from = center(source.getBoundingClientRect());
            const to = center(destination.getBoundingClientRect());
            for (let index = 0; index < Math.min(motion.count, FLIGHT.maxCardsPerEvent); index++) {
              created.push({ id: nextFlightId.current++, resource: motion.resource,
                x: from.x, y: from.y, dx: to.x - from.x, dy: to.y - from.y,
                destination: destinationSelector, delay: index * FLIGHT.staggerMs });
            }
          }
          if (!created.length) return;
          setFlights(current => [...current, ...created]);
          const ids = new Set(created.map(card => card.id));
          window.setTimeout(() => setFlights(current => current.filter(card => !ids.has(card.id))),
            FLIGHT.durationMs + FLIGHT.staggerMs * FLIGHT.maxCardsPerEvent);
        });
      });
      joined.onMessage('error', (data: { message: string }) => setError(data.message));
      joined.onMessage('gameCue', (data: { action: Action['type']; actorId: string; victimId?: string }) => {
        const cues: Partial<Record<Action['type'], SoundCue>> = {
          roll: 'dice', placeRoad: 'build', placeSettlement: 'build', upgradeCity: 'build',
          offerTrade: 'trade', respondTrade: 'trade', acceptTrade: 'trade', bankTrade: 'trade',
          moveRobber: 'robber', buyDevelopment: 'card', playDevelopment: 'card'
        };
        playSound(data.victimId === viewerIdRef.current ? 'robbed' : cues[data.action] ?? 'tap');
      });
      joined.onLeave(() => {
        setRoom(undefined);
        setError('Connection lost. Rejoin using this room code.');
      });
      joined.send('command', { type: 'hello' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join room');
    }
  }

  useEffect(() => {
    if (game?.phase === 'setupSettlement') setMode('settlement');
    else if (game?.phase === 'setupRoad') setMode('road');
    else if (game?.phase === 'robber') setMode('robber');
    else setMode(null);
  }, [game?.phase, game?.setupStep]);

  useEffect(() => setPending(null), [game?.phase, game?.setupStep, game?.turn]);
  useEffect(() => setOfferCollapsed(false), [currentOffer?.id]);

  useEffect(() => {
    if (!isTurn || !game || !['roll', 'action'].includes(game.phase) || game.playedDevelopmentThisTurn) {
      setDevelopmentChoice(null);
      setDevelopmentPick([]);
    }
  }, [isTurn, game?.phase, game?.playedDevelopmentThisTurn]);

  useEffect(() => {
    const soundOnClick = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest('button')) playSound('tap');
    };
    document.addEventListener('click', soundOnClick);
    return () => document.removeEventListener('click', soundOnClick);
  }, []);

  useEffect(() => {
    if (!room || game?.phase !== 'roll' || !isTurn || paused) return;
    const rollWithSpace = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.code !== 'Space' || event.repeat || target.closest('input, select, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      room.send('command', { type: 'action', action: { type: 'roll' } });
    };
    window.addEventListener('keydown', rollWithSpace);
    return () => window.removeEventListener('keydown', rollWithSpace);
  }, [room, game?.phase, isTurn, paused]);

  useEffect(() => {
    if (!flights.length) return;
    let frame: number;
    const followHand = () => {
      for (const card of flights) {
        const destination = document.querySelector(card.destination);
        const sprite = document.querySelector<HTMLElement>(`[data-flight-id="${card.id}"]`);
        if (!destination || !sprite) continue;
        const to = center(destination.getBoundingClientRect());
        sprite.style.setProperty('--flight-x', `${to.x - card.x}px`);
        sprite.style.setProperty('--flight-y', `${to.y - card.y}px`);
      }
      frame = requestAnimationFrame(followHand);
    };
    frame = requestAnimationFrame(followHand);
    return () => cancelAnimationFrame(frame);
  }, [flights]);

  useEffect(() => {
    if (!pending) return;
    const dismissKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPending(null);
    };
    const dismissPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.placement-confirm')) setPending(null);
    };
    window.addEventListener('keydown', dismissKey);
    document.addEventListener('pointerdown', dismissPointer);
    return () => {
      window.removeEventListener('keydown', dismissKey);
      document.removeEventListener('pointerdown', dismissPointer);
    };
  }, [pending]);

  const selectPlacement = (kind: PendingPlacement['kind'], id: string) => {
    if (suppressBoardClick.current) return;
    const attribute = kind === 'road' ? 'data-edge-id' : kind === 'robber' ? 'data-hex-id' : 'data-vertex-id';
    const element = document.querySelector(`[${attribute}="${id}"] [data-legal-placement]`)
      ?? document.querySelector(`[${attribute}="${id}"] > image`);
    const rect = element?.getBoundingClientRect();
    if (!rect) return;
    const spot = center(rect);
    setPending({ kind, id, x: spot.x, y: spot.y });
  };
  const confirmPlacement = () => {
    if (!pending || !game) return;
    const { kind, id } = pending;
    if (kind === 'settlement') act({ type: 'placeSettlement', vertex: id });
    if (kind === 'road') act({ type: 'placeRoad', edge: id });
    if (kind === 'city') act({ type: 'upgradeCity', vertex: id });
    if (kind === 'robber') {
      const candidates = opponents.filter(player =>
        (player.resourceCount ?? 0) > 0 && game.board.hexes[id]!.vertices.some(vertex =>
          player.settlements.includes(vertex) || player.cities.includes(vertex)));
      const chosen = candidates.find(player => player.id === victim) ?? candidates[0];
      act({ type: 'moveRobber', hex: id, victim: chosen?.id });
    }
    setPending(null);
  };
  const applyCamera = (next: typeof camera) => {
    cameraRef.current = next;
    cameraElement.current?.style.setProperty('--pan-x', `${next.x}px`);
    cameraElement.current?.style.setProperty('--pan-y', `${next.y}px`);
    cameraElement.current?.style.setProperty('--zoom', String(next.zoom));
  };
  const changeZoom = (factor: number) => {
    const next = { ...cameraRef.current, zoom: Math.max(CAMERA.minZoom,
      Math.min(CAMERA.maxZoom, cameraRef.current.zoom * factor)) };
    applyCamera(next);
    setCamera(next);
  };
  const pointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY,
      panX: cameraRef.current.x, panY: cameraRef.current.y, moved: false };
  };
  const pointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const activeDrag = drag.current;
    if (!activeDrag) return;
    const distance = Math.hypot(event.clientX - activeDrag.x, event.clientY - activeDrag.y);
    if (distance > CAMERA.dragThreshold && !activeDrag.moved) {
      activeDrag.moved = true;
      cameraElement.current?.classList.add('board-camera-dragging');
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (activeDrag.moved) {
      const x = activeDrag.panX + event.clientX - activeDrag.x;
      const y = activeDrag.panY + event.clientY - activeDrag.y;
      if (pending) setPending(null);
      applyCamera({ ...cameraRef.current, x, y });
    }
  };
  const pointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.moved) {
      suppressBoardClick.current = true;
      requestAnimationFrame(() => { suppressBoardClick.current = false; });
      setCamera(cameraRef.current);
    }
    drag.current = null;
    cameraElement.current?.classList.remove('board-camera-dragging');
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const startTradeFromCard = (resource: Resource) => {
    setDevelopmentChoice(null);
    setGive({ ...emptyHand(), [resource]: 1 });
    setReceive(emptyHand());
    setReceiveAny(false);
    setTradeOpen(true);
  };
  const playChosenDevelopment = () => {
    if (!developmentChoice || developmentPick.length !== DEVELOPMENT_PICK_COUNT[developmentChoice]) return;
    if (developmentChoice === 'monopoly') {
      act({ type: 'playDevelopment', card: developmentChoice, resource: developmentPick[0]! });
    } else {
      act({ type: 'playDevelopment', card: developmentChoice,
        resources: [developmentPick[0]!, developmentPick[1]!] });
    }
    setDevelopmentChoice(null);
    setDevelopmentPick([]);
  };

  if (!room || !snapshot) return <main className="menu-screen">
    <header className="menu-topline"><span>Private prototype</span><span>3–4 players, live online</span></header>
    <PreviewIsland className="menu-art"/>
    <section className="menu-content">
      <h1 className="wordmark">Hex Harbor</h1>
      <p className="menu-description">Roll for resources, trade with the table and build toward {GAME_RULES.targetScore} points on a hex island. Play with friends in a private room, or try the board alone.</p>
      {menuPanel === 'home' ? <nav className="main-menu" aria-label="Main menu">
        <button className="menu-choice featured" onClick={() => setMenuPanel('host')}>
          <span className="choice-icon"><Ship/></span><span className="choice-text"><strong>Host a game</strong><small>Open a private table and share the link</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => setMenuPanel('join')}>
          <span className="choice-icon"><LogIn/></span><span className="choice-text"><strong>Join a game</strong><small>Enter an invite code</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => void connect('sandbox')}>
          <span className="choice-icon"><Hexagon/></span><span className="choice-text"><strong>Sandbox</strong><small>Try builds, cards and trades on your own</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => setMenuPanel('rules')}>
          <span className="choice-icon"><BookOpen/></span><span className="choice-text"><strong>How to play</strong><small>Setup, turns and scoring</small></span><ChevronRight/>
        </button>
      </nav> : <section className="menu-subpanel">
        <button className="back-button" onClick={() => { setMenuPanel('home'); setError(''); }}><ArrowLeft/>Main menu</button>
        {menuPanel === 'rules' ? <>
          <h2>How to play</h2>
          <p>Place two settlements and roads, then take turns rolling, trading, and building. The first player to {GAME_RULES.targetScore} victory points wins.</p>
          <a className="btn-secondary menu-confirm" href="https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf" target="_blank" rel="noreferrer">Read the full rules<ArrowUpRight/></a>
        </> : <>
          <h2>{menuPanel === 'host' ? 'Host a game' : 'Join a game'}</h2>
          <label className="field">Your name<input value={name} onChange={event => setName(event.target.value)}
            maxLength={24} placeholder="Captain's name" autoFocus/></label>
          {menuPanel === 'join' && <label className="field">Room code<input value={roomCode}
            onChange={event => setRoomCode(event.target.value)}
            placeholder="Paste an invite code"/></label>}
          <button className="btn-primary menu-confirm" disabled={menuPanel === 'join' && !roomCode.trim()}
            onClick={() => void connect(menuPanel === 'host' ? 'create' : 'join')}>
            {menuPanel === 'host' ? COPY.create : COPY.join}<ArrowRight/>
          </button>
          {menuPanel === 'join' && roomCode.trim() && localStorage.getItem(STORAGE.token(roomCode.trim())) &&
            <button className="btn-secondary reconnect-button" onClick={() => void connect('reconnect')}>
              Reconnect to my saved seat
            </button>}
        </>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
    </section>
    <footer className="menu-footer"><span>Hex Harbor, a private prototype</span><span>Inspired by the tabletop game designed by Klaus Teuber</span></footer>
  </main>;

  if (!game) {
    const currentSeat = snapshot.seats.find(seat => seat.id === snapshot.viewerId);
    const everyoneReady = snapshot.seats.every(seat => seat.ready);
    const playersNeeded = Math.max(0, GAME_RULES.minPlayers - snapshot.seats.length);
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
          <div className="lobby-heading"><h2>Players</h2><small>{snapshot.seats.length} of {GAME_RULES.maxPlayers} seats</small></div>
          <div className="seat-list">{snapshot.seats.map(seat => <div className="seat" key={seat.id}>
            <span className="seat-avatar" style={{ background: seat.color }}>{seat.name[0]?.toUpperCase()}</span>
            <span className="seat-name">{seat.name}<small>{seat.id === snapshot.hostId ? 'Host' : 'Player'}</small></span>
            <strong className={seat.ready ? 'ready' : ''}>{!seat.connected ? 'Offline' : seat.ready ? 'Ready' : 'Waiting'}</strong>
            {isHost && !seat.connected && <button className="small-button" onClick={() => send({ type: 'removeSeat', playerId: seat.id })}>Remove</button>}
          </div>)}
          {Array.from({ length: GAME_RULES.maxPlayers - snapshot.seats.length }, (_, index) =>
            <div className="seat empty-seat" key={index}><span className="empty-avatar"><Plus/></span><span className="seat-name">Open seat<small>Waiting for a player</small></span></div>)}</div>
          <button className="btn-secondary invite-button" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>Copy invite link<Copy/></button>
          <div className="lobby-heading map-heading"><h2>Map</h2></div>
          <div className="map-picker">{snapshot.maps.map(map => <button key={map.id} disabled={!isHost}
            className={snapshot.mapId === map.id ? 'active' : ''}
            onClick={() => send({ type: 'configure', mapId: map.id, seed: snapshot.seed })}>
            <span className="map-medallion"><Hexagon/></span><span className="map-text"><strong>{map.name}</strong><small>{map.description}</small></span>
          </button>)}</div>
          {snapshot.mapId === 'random' && <label className="seed-label">Map seed<input disabled={!isHost}
            type="number" min="1" value={chosenSeed} onChange={event => setChosenSeed(event.target.value)}
            onBlur={() => send({ type: 'configure', mapId: snapshot.mapId, seed: Number(chosenSeed) })}/></label>}
          <div className="lobby-requirement" role="status">
            <strong>{playersNeeded > 0 ? `Waiting for ${playersNeeded} more ${playersNeeded === 1 ? 'player' : 'players'}`
              : !everyoneReady ? 'Waiting for everyone to ready up' : 'The table is ready'}</strong>
            <span>{GAME_RULES.minPlayers}–{GAME_RULES.maxPlayers} players are needed to start</span>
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
        </section>
      </div>
    </main>;
  }

  const placementCost = pending && pending.kind !== 'robber' && !game.phase.startsWith('setup')
    ? COST[pending.kind] : null;
  const missingResources = placementCost
    ? RESOURCES.filter(resource => (self?.hand?.[resource] ?? 0) < placementCost[resource]) : [];
  const placementMenuHalfWidth = placementCost
    ? Math.max(35, RESOURCES.filter(resource => placementCost[resource] > 0).length * 23) : 35;
  const pendingAllowed = pending?.kind === 'robber'
    ? game.phase === 'robber' && isTurn
    : pending?.kind === 'settlement' ? game.legal.settlements.includes(pending.id)
      : pending?.kind === 'road' ? game.legal.roads.includes(pending.id)
        : pending?.kind === 'city' ? game.legal.cities.includes(pending.id) : false;

  return <main className="game-screen" onContextMenu={event => event.preventDefault()}
    onDragStart={event => event.preventDefault()}>
    <header className="hud-top">
      <button className="hud-menu" aria-label="Table menu" onClick={() => setTableInfoOpen(value => !value)}>
        <img src={GAME_ART.settings} alt=""/>
      </button>
      <div className="hud-location"><small>{snapshot.sandbox ? 'SANDBOX MAP' : 'PLAYING ON'}</small><strong>{snapshot.maps.find(map => map.id === game.mapId)?.name}</strong></div>
      <div className="hud-turn"><small>THE CURRENT TURN</small><strong>{game.phase === 'finished'
        ? `${game.players.find(player => player.id === game.winner)?.name} wins`
        : `${game.players[game.turn]?.name}'s turn`}</strong></div>
      <div className="hud-dice">{game.dice ? <><span>⚄</span> {game.dice[0]} + {game.dice[1]} = {game.dice[0] + game.dice[1]}</> : COPY[game.phase]}</div>
    </header>
    <section className="board-stage" onPointerDown={pointerDown} onPointerMove={pointerMove}
      onPointerUp={pointerUp} onPointerCancel={pointerUp}
      onWheel={event => { event.preventDefault(); changeZoom(event.deltaY < 0 ? CAMERA.zoomStep : 1 / CAMERA.zoomStep); }}>
      {paused && <div className="pause-banner">Game paused while a player is disconnected. {isHost && 'Choose their seat to allow a replacement.'}</div>}
      {game.phase === 'robber' && isTurn && <div className="phase-popover"><label>Rob a player
        <select value={victim} onChange={event => setVictim(event.target.value)}>
          <option value="">Auto-select adjacent player</option>{availableVictims.map(player =>
            <option key={player.id} value={player.id}>{player.name}</option>)}</select>
      </label></div>}
      {game.phase === 'discard' && game.discards[snapshot.viewerId] && <div className="phase-popover discard-controls">
        <p>Return {game.discards[snapshot.viewerId]} cards</p>
        <HandEditor value={discard} onChange={setDiscard}/>
        <button className="btn-primary" disabled={sumHand(discard) !== game.discards[snapshot.viewerId]}
          onClick={() => { act({ type: 'discard', cards: discard }); setDiscard(emptyHand()); }}>Discard cards</button>
      </div>}
      {error && <div className="game-error" role="alert">{error}</div>}
      <div ref={cameraElement} className="board-camera" style={{ '--pan-x': `${camera.x}px`,
        '--pan-y': `${camera.y}px`, '--zoom': camera.zoom } as CSSProperties}>
        <Board board={game.board} players={game.players} legal={game.legal} mode={mode}
          selected={pending} viewerId={snapshot.viewerId}
          onVertex={id => selectPlacement(mode === 'city' ? 'city' : 'settlement', id)}
          onEdge={id => selectPlacement('road', id)}
          onHex={id => selectPlacement('robber', id)}
          onOwnedSettlement={id => selectPlacement('city', id)}/>
      </div>
      <div className="board-zoom" onPointerDown={event => event.stopPropagation()}>
        <button aria-label="Zoom in" onClick={() => changeZoom(CAMERA.zoomStep)}><Plus/></button>
        <button aria-label="Zoom out" onClick={() => changeZoom(1 / CAMERA.zoomStep)}><Minus/></button>
        <button aria-label="Reset board view" onClick={() => {
          const reset = { x: 0, y: 0, zoom: 1 };
          applyCamera(reset);
          setCamera(reset);
        }}><LocateFixed/></button>
      </div>
      <button className={`dice-display ${game.phase === 'roll' && isTurn && !paused ? 'dice-rollable' : ''}`}
        key={`${game.dice?.join('-') ?? 'idle'}-${game.lastEvent}`}
        aria-label={game.phase === 'roll' && isTurn ? 'Roll dice' : 'Dice result'}
        title={game.phase === 'roll' && isTurn ? 'Roll dice (Space)' : undefined}
        disabled={game.phase !== 'roll' || !isTurn || paused}
        onPointerDown={event => event.stopPropagation()}
        onClick={() => act({ type: 'roll' })}>
        <img src={DICE_ASSETS[(game.dice ?? DICE_IDLE)[0]]} alt=""/>
        <img src={DICE_ASSETS[(game.dice ?? DICE_IDLE)[1]]} alt=""/>
      </button>
      <div className="board-footer"><span>{game.lastEvent}</span><span>{snapshot.sandbox ? 'Sandbox, resets when you leave' : `First to ${game.targetScore} points`}</span></div>
    </section>
    <aside className="game-sidebar">
      <div className="event-scroll"><strong>Game log</strong><p>{game.lastEvent}</p>
        <small>Room {snapshot.roomId}</small></div>
      <div className="bank-panel" data-bank>
        <img className="bank-icon" src={GAME_ART.bank} alt="Bank"/>
        {RESOURCES.map(resource => <div className="bank-card" key={resource} data-bank-resource={resource}>
          <img src={RESOURCE_ASSETS[resource]} alt={RESOURCE_LABELS[resource]}/>
          <strong>{game.bank[resource]}</strong>
        </div>)}
        <div className="bank-card"><img src={GAME_ART.developmentBack} alt="Development cards"/>
          <strong>{game.developmentRemaining}</strong></div>
      </div>
      <div className="rail-header"><span className="section-kicker">Players</span><strong>{game.players.length}</strong></div>
      <div className="player-list">{game.players.map(player => <div
        className={`player-line ${player.id === game.players[game.turn]?.id ? 'current' : ''}`}
        key={player.id} data-player-hand={player.id}>
        <span className="player-avatar" style={{ '--player-color': player.color } as React.CSSProperties}>{player.name[0]?.toUpperCase()}</span>
        <span className="player-name"><strong>{player.name}{player.id === snapshot.viewerId && ' (you)'}</strong><small>{snapshot.sandbox && player.id !== snapshot.viewerId ? 'Demo player' : !player.connected ? 'Offline' : player.id === game.players[game.turn]?.id ? 'Taking a turn' : 'At the table'}</small></span>
        <span className="player-stat" aria-label={`${player.victoryPoints} victory points`}>
          <img src={GAME_ART.developmentBack} alt=""/><strong>{player.victoryPoints}</strong></span>
        <span className="player-stat" aria-label={`${player.id === snapshot.viewerId ? sumHand(player.hand!) : player.resourceCount} resource cards`}>
          <img src={GAME_ART.resourceBack} alt=""/>
          <strong>{player.id === snapshot.viewerId ? sumHand(player.hand!) : player.resourceCount}</strong></span>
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
    </aside>
    <section className="game-dock">
      <div className="dock-actions">
        {game.phase === 'roll' && isTurn && <>
          {game.freeRoads > 0 && <button className={`command-button ${mode === 'road' ? 'selected' : ''}`}
            onClick={() => setMode(mode === 'road' ? null : 'road')}>
            <img src={BUILD_ASSETS.road} alt=""/><strong>Free road</strong><small>{game.freeRoads} left</small></button>}
        </>}
        <>
          <button className={`command-button ${tradeOpen ? 'selected' : ''}`}
            disabled={game.phase !== 'action' || !isTurn}
            onClick={() => { setDevelopmentChoice(null); setTradeOpen(value => !value); }}><img src={GAME_ART.trade} alt=""/><strong>Trade</strong></button>
          {(['road', 'settlement', 'city'] as const).map(build => <button key={build}
            className={`command-button ${mode === build ? 'selected' : ''}`}
            disabled={game.phase !== 'action' || !isTurn || !game.legal[build === 'road' ? 'roads' : build === 'city' ? 'cities' : 'settlements'].length}
            onClick={() => setMode(mode === build ? null : build)}>
            <img src={BUILD_ASSETS[build]} alt=""/><strong>{build[0]!.toUpperCase() + build.slice(1)}</strong>
            <small>{BUILD_COST_LABELS[build]}</small>
          </button>)}
          <button className="command-button" disabled={game.phase !== 'action' || !isTurn || !game.developmentRemaining ||
            !RESOURCES.every(resource => (self?.hand?.[resource] ?? 0) >= COST.development[resource])}
            onClick={() => act({ type: 'buyDevelopment' })}>
            <img src={GAME_ART.developmentBack} alt=""/><strong>Development</strong></button>
          <button className="command-button command-primary" disabled={game.phase !== 'action' || !isTurn}
            onClick={() => act({ type: 'endTurn' })}>
            <img src={GAME_ART.endTurn} alt=""/><strong>{snapshot.sandbox ? 'Next turn' : 'End turn'}</strong></button>
        </>
      </div>
      <div className="hand-panel" aria-label="Your hand">
        <div className="resource-grid">{RESOURCES.map(resource => <button className="resource" key={resource}
          data-self-resource={resource} disabled={!self?.hand?.[resource]}
          title={`Offer ${RESOURCE_LABELS[resource]} in a trade`}
          onClick={() => startTradeFromCard(resource)}>
          <img src={RESOURCE_ASSETS[resource]} alt={RESOURCE_LABELS[resource]}/>
          <strong>{self?.hand?.[resource] ?? 0}</strong></button>)}</div>
        <div className="development-cards">{self?.development.map((card, index) => <button
          key={`${card}-${index}`} title={card.replace(/([A-Z])/g, ' $1')}
          disabled={!isTurn || !['roll', 'action'].includes(game.phase) || card === 'victoryPoint' ||
            self.development.filter(item => item === card).length <=
            self.newDevelopment.filter(item => item === card).length || game.playedDevelopmentThisTurn}
          onClick={() => {
            if (card === 'monopoly' || card === 'yearPlenty') {
              setDevelopmentChoice(card);
              setDevelopmentPick([]);
              setTradeOpen(false);
              setPending(null);
            } else act({ type: 'playDevelopment', card });
          }}>
          <img src={DEVELOPMENT_ASSETS[card]} alt={card.replace(/([A-Z])/g, ' $1')}/>
        </button>)}</div>
      </div>
    </section>
    {pending && <div className="placement-menu" role="dialog" aria-label={`Place ${pending.kind}`}
      style={{ left: Math.max(placementMenuHalfWidth, Math.min(window.innerWidth - placementMenuHalfWidth, pending.x)),
        top: Math.max(placementCost ? 145 : 75, Math.min(window.innerHeight - 65, pending.y - 12)) }}>
      {placementCost && <div className="placement-cost">
        {RESOURCES.filter(resource => placementCost[resource] > 0).map(resource => <div key={resource}
          className={(self?.hand?.[resource] ?? 0) < placementCost[resource] ? 'missing' : ''}>
          <img src={RESOURCE_ASSETS[resource]} alt={RESOURCE_LABELS[resource]}/>
          <strong>{placementCost[resource]}</strong>
        </div>)}
      </div>}
      <button className="placement-confirm" disabled={!pendingAllowed}
        aria-label={`Confirm ${pending.kind}`} onClick={confirmPlacement}>
        <img src={pending.kind === 'robber' ? GAME_ART.robber : BUILD_ASSETS[pending.kind]} alt=""/>
      </button>
      {missingResources.length > 0 && <span className="sr-only">Need {missingResources.map(resource => RESOURCE_LABELS[resource]).join(', ')}</span>}
    </div>}
    {tableInfoOpen && <div className="table-menu" role="dialog" aria-label="Table menu">
      <button className="icon-button close-dialog" aria-label="Close table menu" onClick={() => setTableInfoOpen(false)}><X/></button>
      <span className="section-kicker">Table menu</span><h2>{snapshot.maps.find(map => map.id === game.mapId)?.name}</h2>
      <p>{snapshot.sandbox ? 'Explore builds, cards, trades, and maps at your own pace.' : `Room ${snapshot.roomId} · First to ${game.targetScore} points`}</p>
      <button className="btn-secondary menu-action sound-toggle" onClick={() => {
        setAudioOn(value => { setSoundEnabled(!value); return !value; });
      }}>Sound: {audioOn ? 'On' : 'Off'}</button>
      {snapshot.sandbox ? <div className="sandbox-tools">
        <button className="btn-secondary" onClick={() => send({ type: 'sandbox', command: 'refill' })}>Refill resources</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode(null); send({ type: 'sandbox', command: 'roll' }); }}>Next roll</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode('robber'); send({ type: 'sandbox', command: 'robber' }); setTableInfoOpen(false); }}>Move robber</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode(null); send({ type: 'sandbox', command: 'reset' }); }}>Reset table</button>
        <label className="field">Map<select value={snapshot.mapId} onChange={event => {
          setPending(null); setMode(null);
          send({ type: 'sandbox', command: 'map', mapId: event.target.value, newSeed: event.target.value === 'random' });
        }}>{snapshot.maps.filter(map => map.supportedPlayers.includes(GAME_RULES.minPlayers) && !map.expansions.length)
          .map(map => <option key={map.id} value={map.id}>{map.name}</option>)}</select></label>
        {snapshot.mapId === 'random' && <button className="btn-secondary" onClick={() => send({ type: 'sandbox', command: 'reset', newSeed: true })}>Shuffle map</button>}
        <button className="btn-secondary sandbox-leave" onClick={leaveSandbox}>Leave sandbox</button>
      </div> : <button className="btn-secondary menu-action" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>Copy invite link<Copy/></button>}
      <a className="text-link" href="https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf"
        target="_blank" rel="noreferrer">Read the rules<ArrowUpRight/></a>
    </div>}
    {game.phase === 'action' && tradeOpen && <div className="trade-panel" role="dialog" aria-label="Trade">
      <div className="trade-panel-head"><strong>Trade</strong><button className="icon-button" aria-label="Close trade" onClick={() => setTradeOpen(false)}><X/></button></div>
      <div className="trade-card-row" aria-label="You give">
        <span className="trade-direction" title="You give"><ArrowDown/></span>
        {RESOURCES.map(resource => <div className="trade-card-control" key={resource}>
          <button aria-label={`Give ${RESOURCE_LABELS[resource]}`} disabled={!self?.hand?.[resource] || give[resource] >= (self?.hand?.[resource] ?? 0)}
            onClick={() => setGive(current => ({ ...current, [resource]: current[resource] + 1 }))}>
            <img src={RESOURCE_ASSETS[resource]} alt=""/>{give[resource] > 0 && <strong>{give[resource]}</strong>}
          </button>
          {give[resource] > 0 && <button className="trade-decrement" aria-label={`Remove ${RESOURCE_LABELS[resource]} from offer`}
            onClick={() => setGive(current => ({ ...current, [resource]: Math.max(0, current[resource] - 1) }))}><Minus/></button>}
        </div>)}
        <span className="trade-row-end"><img src={GAME_ART.bank} alt="Bank"/></span>
      </div>
      <div className="trade-card-row" aria-label="You receive">
        <span className="trade-direction" title="You receive"><ArrowUp/></span>
        {RESOURCES.map(resource => <div className="trade-card-control" key={resource}>
          <button aria-label={`Receive ${RESOURCE_LABELS[resource]}`} disabled={receiveAny}
            onClick={() => setReceive(current => ({ ...current, [resource]: current[resource] + 1 }))}>
            <img src={RESOURCE_ASSETS[resource]} alt=""/>{receive[resource] > 0 && <strong>{receive[resource]}</strong>}
          </button>
          {receive[resource] > 0 && <button className="trade-decrement" aria-label={`Remove ${RESOURCE_LABELS[resource]} from request`}
            onClick={() => setReceive(current => ({ ...current, [resource]: Math.max(0, current[resource] - 1) }))}><Minus/></button>}
        </div>)}
        <button className={`trade-wildcard ${receiveAny ? 'active' : ''}`} aria-label="Request any resource"
          onClick={() => { setReceiveAny(value => !value); setReceive(emptyHand()); }}>
          <img src={GAME_ART.wildcard} alt=""/>
        </button>
      </div>
      <div className="bank-rates" aria-label="Your bank trade ratios">
        <strong>Bank rates</strong>
        {RESOURCES.map(resource => <div key={resource} title={`${RESOURCE_LABELS[resource]} trades at ${bankRates[resource]} to 1`}>
          <img src={RESOURCE_ASSETS[resource]} alt=""/><span>{bankRates[resource]}:1</span>
        </div>)}
      </div>
      <div className="trade-panel-actions">
        <button className="btn-secondary trade-clear" onClick={() => { setGive(emptyHand()); setReceive(emptyHand()); setReceiveAny(false); }}>Clear</button>
        {bankTrade && <button className="btn-secondary bank-submit" disabled={!canOffer}
          onClick={() => submitTrade('bank')}>Trade with bank</button>}
        <button className="btn-primary" disabled={!canOffer} onClick={() => submitTrade('players')}>
          Offer to everyone</button>
      </div>
    </div>}
    {currentOffer && <aside className={`trade-notification ${offerCollapsed ? 'collapsed' : ''}`}
      aria-label="Trade offer" role="status">
      <div className="trade-notification-heading">
        <div className="trade-notification-players" aria-label="Players in this trade">
          {(currentOffer.from === snapshot.viewerId ? opponents : game.players.filter(player => player.id === currentOffer.from))
            .map(player => {
              const response = currentOffer.responses[player.id];
              return response?.status === 'accepted' && currentOffer.from === snapshot.viewerId
                ? <button key={player.id} className="trade-response-accepted" title={`Accept ${player.name}'s trade`}
                  aria-label={`Accept trade with ${player.name}`}
                  onClick={() => act({ type: 'acceptTrade', offerId: currentOffer.id, partnerId: player.id })}><Check/></button>
                : <span key={player.id} className={`trade-response-avatar ${response?.status === 'rejected' ? 'rejected' : ''}`}
                  title={`${player.name}: ${response?.status ?? 'pending'}`}
                  style={{ '--player-color': player.color } as CSSProperties}>
                  {response?.status === 'rejected' ? <X/> : player.name[0]?.toUpperCase()}
                </span>;
            })}
        </div>
        <button className="icon-button trade-collapse" aria-label={offerCollapsed ? 'Expand trade offer' : 'Minimize trade offer'}
          aria-expanded={!offerCollapsed} onClick={() => setOfferCollapsed(value => !value)}>
          {offerCollapsed ? <ChevronDown/> : <ChevronUp/>}</button>
      </div>
      {!offerCollapsed && <><div className="trade-summary">
        <span>{RESOURCES.filter(resource => currentOffer.give[resource]).map(resource =>
          `${currentOffer.give[resource]} ${RESOURCE_LABELS[resource]}`).join(', ')}</span>
        <b>for</b>
        <span>{currentOffer.receiveAny ? 'any resource' : RESOURCES.filter(resource =>
          currentOffer.receive[resource]).map(resource => `${currentOffer.receive[resource]} ${RESOURCE_LABELS[resource]}`).join(', ')}</span>
      </div>
      {currentOffer.from === snapshot.viewerId ? <div className="trade-response-actions">
        <button className="btn-secondary trade-cancel" aria-label="Cancel trade offer"
          onClick={() => act({ type: 'cancelTrade', offerId: currentOffer.id })}>Cancel offer</button>
      </div> : <div className="trade-response-actions">
        {currentOffer.receiveAny && <select aria-label="Pay with resource" value={wildcardPayment}
          onChange={event => setWildcardPayment(event.target.value as Resource)}>
          {RESOURCES.map(resource => <option key={resource} value={resource} disabled={!self?.hand?.[resource]}>
            {RESOURCE_LABELS[resource]}</option>)}
        </select>}
        <button className={`btn-secondary ${currentOffer.responses[snapshot.viewerId]?.status === 'accepted' ? 'chosen' : ''}`}
          disabled={currentOffer.receiveAny ? !self?.hand?.[wildcardPayment]
            : !RESOURCES.every(resource => (self?.hand?.[resource] ?? 0) >= currentOffer.receive[resource])}
          onClick={() => act({ type: 'respondTrade', offerId: currentOffer.id, accept: true,
            resource: currentOffer.receiveAny ? wildcardPayment : undefined })}>Accept</button>
        <button className={`btn-secondary ${currentOffer.responses[snapshot.viewerId]?.status === 'rejected' ? 'chosen' : ''}`}
          onClick={() => act({ type: 'respondTrade', offerId: currentOffer.id, accept: false })}>Reject</button>
      </div>}</>}
    </aside>}
    {developmentChoice && <div className="trade-panel development-picker" role="dialog"
      aria-label={DEVELOPMENT_PICK_TITLE[developmentChoice]}>
      <div className="trade-panel-head"><strong>{DEVELOPMENT_PICK_TITLE[developmentChoice]}</strong>
        <button className="icon-button" aria-label="Close development choice" onClick={() => setDevelopmentChoice(null)}><X/></button></div>
      <div className="development-picker-body">
        <div className="development-picker-resources">{RESOURCES.map(resource => {
          const chosen = developmentPick.filter(item => item === resource).length;
          const available = developmentChoice === 'monopoly' || game.bank[resource] > chosen;
          return <button key={resource} className={chosen ? 'chosen' : ''}
            aria-label={`Choose ${RESOURCE_LABELS[resource]}`}
            disabled={!available || (developmentChoice === 'yearPlenty' && developmentPick.length >= DEVELOPMENT_PICK_COUNT.yearPlenty)}
            onClick={() => setDevelopmentPick(current => developmentChoice === 'monopoly'
              ? [resource] : [...current, resource])}>
            <img src={RESOURCE_ASSETS[resource]} alt=""/>
            {developmentChoice === 'yearPlenty' && <span>{game.bank[resource]} in bank</span>}
          </button>;
        })}</div>
        <div className="development-picker-selection" aria-label="Selected resources">
          {Array.from({ length: DEVELOPMENT_PICK_COUNT[developmentChoice] }, (_, index) =>
            developmentPick[index] ? <button key={index} aria-label={`Remove ${RESOURCE_LABELS[developmentPick[index]!]}`}
              onClick={() => setDevelopmentPick(current => current.filter((_, selectedIndex) => selectedIndex !== index))}>
              <img src={RESOURCE_ASSETS[developmentPick[index]!]} alt={RESOURCE_LABELS[developmentPick[index]!]}/>
            </button> : <span key={index} aria-hidden="true">?</span>)}
        </div>
      </div>
      <div className="trade-panel-actions"><button className="btn-primary"
        disabled={developmentPick.length !== DEVELOPMENT_PICK_COUNT[developmentChoice]}
        onClick={playChosenDevelopment}>Play card</button></div>
    </div>}
    {flights.map(card => <div className="resource-flight" key={card.id} data-flight-id={card.id}
      style={{ left: card.x, top: card.y, '--flight-x': `${card.dx}px`,
        '--flight-y': `${card.dy}px`, animationDelay: `${card.delay}ms` } as CSSProperties}>
      <img src={card.resource ? RESOURCE_ASSETS[card.resource] : GAME_ART.resourceBack} alt=""/>
    </div>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<App/>);
