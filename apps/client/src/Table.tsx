import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUpRight, BookOpen, ChartColumn, Check, Copy, LocateFixed, Maximize, Minus, Plus, Volume2, VolumeX, X } from 'lucide-react';
import { COST, GAME_RULES, amount, emptyHand, sumHand, type GameRecord, type Hand } from '@hex/rules';
import { ActionAnchors, ActionPrompt, ActionTargets, DEVELOPMENT, TRADE, begin, cancelPick, menusFor, pickIsStale } from './actions';
import { Board } from './Board';
import { eventDieArt } from './art';
import { BUILD_ASSETS, COPY, DICE_ASSETS, GAME_ART, cardAsset, cardLabel, freeRoadStatus } from './constants';
import { Dock, SHORTCUTS, canBuild, freeRoadsNow, canBuyDevelopment, canEndTurn, canTrade, withShortcut, type ShortcutId } from './Dock';
import { DevelopmentPicker, developmentReady, type DevelopmentChoice } from './DevelopmentPicker';
import { clientModulesFor, type ModuleContext, type SpotChoice, type SpotKind } from './modules';
import { DiceStats } from './Chat';
import { EndScreen } from './EndScreen';
import { ReplayViewer } from './ReplayViewer';
import { PlacementMenu } from './PlacementMenu';
import { Sidebar } from './Sidebar';
import { playSound, setSoundEnabled, setSoundVolume, soundEnabled, soundVolume } from './sound';
import { TradeOffer, TradePanel, type TradeDraft } from './TradePanel';
import { center } from './useRoom';
import type { BuildMode, FlyingCard, PendingPlacement, SelfPlayer, Snapshot, VisibleGame } from './types';

const CAMERA = { minZoom: .65, maxZoom: 2.5, zoomStep: 1.18, dragThreshold: 5 } as const;
const DICE_IDLE: readonly number[] = [1, GAME_RULES.diceSides];
const inviteUrl = (id: string) => `${location.origin}?room=${id}`;
const RULES_URL = 'https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf';
const KNIGHT_COPY = { title: 'Play Knight', question: 'Play Knight and move the robber?', confirm: 'Play Knight', cancel: 'Cancel' } as const;
const TYPING_TARGET = 'input:not([type="range"]), select, textarea, [contenteditable="true"]';

interface Props {
  snapshot: Snapshot; game: VisibleGame; error: string; flights: FlyingCard[]; clockOffset: number;
  send: (command: object) => void; act: (action: object) => void; leaveSandbox: () => void;
  records: Record<number, GameRecord>; requestReplay: (id: number) => void;
}

/** The game screen: owns the board camera, placement mode and the panels that hang off it. */
export function Table({ snapshot, game, error, flights, clockOffset, send, act, leaveSandbox, records, requestReplay }: Props) {
  const self = game.players.find(player => player.id === snapshot.viewerId) as SelfPlayer | undefined;
  const isTurn = game.players[game.turn]?.id === snapshot.viewerId;
  const isHost = snapshot.hostId === snapshot.viewerId;
  const paused = game.players.some(player => !player.connected);
  const opponents = game.players.filter(player => player.id !== snapshot.viewerId);
  const owedDiscard = game.pending.find(decision => decision.kind === 'discard' && decision.player === snapshot.viewerId);
  const [mode, setMode] = useState<BuildMode>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const ctx: ModuleContext = { snapshot, game, viewerId: snapshot.viewerId, self, isTurn, act, mode, setMode, selection, setSelection };

  const menus = menusFor(ctx);
  useEffect(() => { if (pickIsStale(ctx)) cancelPick(ctx); });

  const [pending, setPending] = useState<PendingPlacement | null>(null);
  const [robberHex, setRobberHex] = useState<string | null>(null);
  const [discard, setDiscard] = useState<Hand>(emptyHand(game.expansions));
  const [tradeOpen, setTradeOpen] = useState(false);
  const [draft, setDraftState] = useState<TradeDraft>({ give: emptyHand(game.expansions), receive: emptyHand(game.expansions), receiveAny: false });
  const [developmentChoice, setDevelopmentChoice] = useState<DevelopmentChoice | null>(null);
  const [developmentPick, setDevelopmentPick] = useState<string[]>([]);
  const [audioOn, setAudioOn] = useState(soundEnabled());
  const [volume, setVolume] = useState(soundVolume());
  const toggleAudio = () => setAudioOn(value => { setSoundEnabled(!value); return !value; });
  const [tableInfoOpen, setTableInfoOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  /** Results of a finished game: opened from the table menu, or shown by itself when the current game ends. */
  const [resultsId, setResultsId] = useState<number | null>(null);
  const [closedResults, setClosedResults] = useState<number | null>(null);
  const [replayId, setReplayId] = useState<number | null>(null);
  const latestReplay = snapshot.replays?.at(-1);
  const shownResults = resultsId ?? (game.phase === 'finished' && latestReplay && closedResults !== latestReplay.id ? latestReplay.id : null);
  const rollCount = Object.values(snapshot.diceCounts ?? {}).reduce((a, b) => a + b, 0);
  const [rollsSeen, setRollsSeen] = useState(rollCount);
  // Opening the chart marks every roll seen; a table reset clears the counts.
  if ((statsOpen && rollsSeen !== rollCount) || rollCount < rollsSeen) setRollsSeen(rollCount);
  /** Viewport spot (card centre, card top) the Knight confirmation hangs above. */
  const [knightConfirm, setKnightConfirm] = useState<{ x: number; top: number } | null>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef(camera);
  const cameraElement = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const suppressBoardClick = useRef(false);
  const robberCandidates = (hex: string) => opponents.filter(player =>
    (player.resourceCount ?? 0) > 0 && game.board.hexes[hex]!.vertices.some(vertex =>
      player.settlements.includes(vertex) || player.cities.includes(vertex)));

  useEffect(() => {
    if (game.phase === 'setupSettlement') setMode('settlement');
    else if (game.phase === 'setupRoad') setMode('road');
    else if (game.phase === 'robber') setMode('robber');
    else setMode(freeRoadsNow(game, isTurn) ? 'road' : null);
  }, [game.phase, game.setupStep]);
  useEffect(() => { setPending(null); setSelection(null); setRobberHex(null); }, [game.phase, game.setupStep, game.turn]);
  // Road Building: placing starts at once, and ends with the last free road.
  const freeRoadTotal = useRef(0);
  const lastFreeRoads = useRef(game.freeRoads);
  useEffect(() => {
    const before = lastFreeRoads.current;
    lastFreeRoads.current = game.freeRoads;
    if (game.freeRoads > before) { freeRoadTotal.current = game.freeRoads; if (freeRoadsNow(game, isTurn)) setMode('road'); }
    else if (before > 0 && game.freeRoads === 0 && mode === 'road') setMode(null);
  }, [game.freeRoads]);
  // A build mode ends once nothing more of that piece can be placed (e.g. the last road was just paid for).
  useEffect(() => {
    const build = (['road', 'settlement', 'city'] as const).find(piece => piece === mode);
    if (build && ['roll', 'action'].includes(game.phase) && !canBuild(game, isTurn, build)) setMode(null);
  }, [game, mode, isTurn]);
  useEffect(() => { if (!owedDiscard) setDiscard(emptyHand(game.expansions)); }, [owedDiscard?.id]);
  useEffect(() => {
    if (!isTurn || !['roll', 'action'].includes(game.phase) || game.playedDevelopmentThisTurn) {
      setDevelopmentChoice(null);
      setDevelopmentPick([]);
      setKnightConfirm(null);
    }
  }, [isTurn, game.phase, game.playedDevelopmentThisTurn]);
  useEffect(() => {
    const soundOnClick = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest('button')) playSound('tap');
    };
    document.addEventListener('click', soundOnClick);
    return () => document.removeEventListener('click', soundOnClick);
  }, []);
  // Layout effect: a key pressed right after the table changes must not meet the previous render's handler.
  useLayoutEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING_TARGET)) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const shortcut = SHORTCUTS.find(item => (item.keys as readonly string[]).includes(key));
      if (shortcut && runShortcut(shortcut.id)) event.preventDefault();
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  });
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
    const dismissKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setPending(null); };
    const dismissPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.placement-confirm, .choice-menu')) setPending(null);
    };
    window.addEventListener('keydown', dismissKey);
    document.addEventListener('pointerdown', dismissPointer);
    return () => {
      window.removeEventListener('keydown', dismissKey);
      document.removeEventListener('pointerdown', dismissPointer);
    };
  }, [pending]);
  useEffect(() => {
    if (!statsOpen) return;
    const dismissPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.dice-stats-panel, .dice-stats-toggle')) setStatsOpen(false);
    };
    document.addEventListener('pointerdown', dismissPointer);
    return () => document.removeEventListener('pointerdown', dismissPointer);
  }, [statsOpen]);

  const selectPlacement = (kind: PendingPlacement['kind'], id: string) => {
    if (suppressBoardClick.current) return;
    const attribute = kind === 'road' ? 'data-edge-id' : kind === 'robber' ? 'data-hex-id' : 'data-vertex-id';
    const element = document.querySelector(`[${attribute}="${id}"] [data-legal-placement]`)
      ?? document.querySelector(`[${attribute}="${id}"] [data-suggest-spot]`)
      ?? document.querySelector(`[${attribute}="${id}"] image`);
    const rect = element?.getBoundingClientRect();
    if (!rect) return;
    const spot = center(rect);
    setPending({ kind, id, x: spot.x, y: spot.y });
  };
  const place = ({ kind, id }: Pick<PendingPlacement, 'kind' | 'id'>) => {
    if (kind === 'settlement') act({ type: 'placeSettlement', vertex: id });
    if (kind === 'road') act({ type: 'placeRoad', edge: id });
    if (kind === 'city') act({ type: 'upgradeCity', vertex: id });
    if (kind === 'robber') {
      const candidates = robberCandidates(id);
      // Several neighbours: the robber waits on the hex until the viewer picks whom to rob.
      if (candidates.length > 1) setRobberHex(id);
      else act({ type: 'moveRobber', hex: id, victim: candidates[0]?.id });
    }
    setPending(null);
  };
  const confirmPlacement = () => { if (pending) place(pending); };
  const applyCamera = (next: typeof camera) => {
    cameraRef.current = next;
    cameraElement.current?.style.setProperty('--pan-x', `${next.x}px`);
    cameraElement.current?.style.setProperty('--pan-y', `${next.y}px`);
    cameraElement.current?.style.setProperty('--zoom', String(next.zoom));
  };
  const changeZoom = (factor: number) => {
    const next = { ...cameraRef.current, zoom: Math.max(CAMERA.minZoom, Math.min(CAMERA.maxZoom, cameraRef.current.zoom * factor)) };
    applyCamera(next);
    setCamera(next);
  };
  const resetView = () => { const reset = { x: 0, y: 0, zoom: 1 }; applyCamera(reset); setCamera(reset); };
  const toggleTrade = () => { setDevelopmentChoice(null); setTradeOpen(value => !value); };
  const toggleMenu = () => { setGuideOpen(false); setStatsOpen(false); setTableInfoOpen(value => !value); };
  const toggleGuide = () => { setTableInfoOpen(false); setStatsOpen(false); setGuideOpen(value => !value); };
  const toggleStats = () => { setTableInfoOpen(false); setGuideOpen(false); setStatsOpen(value => !value); };
  const pointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, panX: cameraRef.current.x, panY: cameraRef.current.y, moved: false };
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
      if (pending) setPending(null);
      applyCamera({ ...cameraRef.current, x: activeDrag.panX + event.clientX - activeDrag.x, y: activeDrag.panY + event.clientY - activeDrag.y });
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
  const startTrade = (card: string) => {
    setDevelopmentChoice(null);
    setDraftState({ give: { ...emptyHand(game.expansions), [card]: 1 }, receive: emptyHand(game.expansions), receiveAny: false });
    setTradeOpen(true);
  };
  const playChosenDevelopment = () => {
    if (!developmentChoice || !developmentReady(developmentChoice, developmentPick)) return;
    if (developmentChoice === 'monopoly') act({ type: 'playDevelopment', card: developmentChoice, resource: developmentPick[0] });
    else act({ type: 'playDevelopment', card: developmentChoice, resources: [developmentPick[0], developmentPick[1]] });
    setDevelopmentChoice(null);
    setDevelopmentPick([]);
  };
  const pendingAllowed = pending?.kind === 'robber'
    ? game.phase === 'robber' && isTurn
    : pending?.kind === 'settlement' ? game.legal.settlements.includes(pending.id)
      : pending?.kind === 'road' ? game.legal.roads.includes(pending.id)
        : pending?.kind === 'city' ? game.legal.cities.includes(pending.id) : false;
  /** Runs a keyboard shortcut if it is legal right now; returns whether it did anything. */
  const runShortcut = (id: ShortcutId): boolean => {
    switch (id) {
      case 'roll':
        if (game.phase !== 'roll' || !isTurn || paused) return false;
        act({ type: 'roll' }); return true;
      case 'endTurn':
        if (!canEndTurn(game, isTurn)) return false;
        act({ type: 'endTurn' }); return true;
      case 'trade':
        if (!canTrade(game, isTurn) && !menus.has(TRADE)) return false;
        toggleTrade(); return true;
      case 'development':
        if (menus.has(DEVELOPMENT)) { begin(ctx, menus.get(DEVELOPMENT)![0]!.command); return true; }
        if (!canBuyDevelopment(game, isTurn, self)) return false;
        act({ type: 'buyDevelopment' }); return true;
      case 'road': case 'settlement': case 'city':
        if (!canBuild(game, isTurn, id)) return false;
        setMode(mode === id ? null : id); return true;
      case 'confirm':
        if (!pending || pending.choices || !pendingAllowed) return false;
        confirmPlacement(); return true;
      case 'cancel':
        if (pending) return false; // the placement menu closes itself on Escape
        if (knightConfirm) setKnightConfirm(null);
        else if (guideOpen || tableInfoOpen || statsOpen || tradeOpen || developmentChoice) {
          setGuideOpen(false); setTableInfoOpen(false); setStatsOpen(false); setTradeOpen(false); setDevelopmentChoice(null);
        } else if (mode && ['roll', 'action'].includes(game.phase)) cancelPick(ctx);
        else return false;
        return true;
      case 'zoomIn': changeZoom(CAMERA.zoomStep); return true;
      case 'zoomOut': changeZoom(1 / CAMERA.zoomStep); return true;
      case 'resetView': resetView(); return true;
      case 'menu': toggleMenu(); return true;
      case 'mute': toggleAudio(); return true;
      case 'guide': toggleGuide(); return true;
    }
  };
  const dice = game.dice ?? DICE_IDLE;
  const diceTotal = (game.dice ?? []).slice(0, GAME_RULES.baseDiceCount).reduce((a, b) => a + b, 0);
  const mapName = snapshot.maps.find(map => map.id === game.mapId)?.name;
  const modules = clientModulesFor(game.expansions);
  // Outside a build mode, a click on an empty spot offers every piece that fits there.
  const suggesting = !mode && isTurn && game.phase === 'action';
  const spotChoices = (kind: SpotKind, id: string): SpotChoice[] => {
    const { buildable } = game.legal;
    const base = (piece: 'settlement' | 'road' | 'city', label: string, legal: string[]): SpotChoice =>
      ({ id: piece, label, icon: BUILD_ASSETS[piece], cost: piece === 'road' && game.freeRoads ? {} : COST[piece], allowed: legal.includes(id), confirm: () => place({ kind: piece, id }) });
    const pieces = kind === 'edge'
      ? buildable.roads.includes(id) ? [base('road', 'Road', game.legal.roads)] : []
      : [...buildable.settlements.includes(id) ? [base('settlement', 'Settlement', game.legal.settlements)] : [],
        ...buildable.cities.includes(id) ? [base('city', 'City', game.legal.cities)] : []];
    return pieces;
  };
  const kindOf = (id: string): SpotKind | undefined => game.board.vertices[id] ? 'vertex' : game.board.edges[id] ? 'edge' : undefined;
  const suggest = suggesting ? {
    vertices: new Set(Object.keys(game.board.vertices).filter(id => spotChoices('vertex', id).length)),
    edges: new Set(Object.keys(game.board.edges).filter(id => spotChoices('edge', id).length))
  } : undefined;
  /** What a piece, tile, empty spot or hand card offers now: base pieces that fit there, then what the expansion adds. */
  const choicesAt = (id: string) => {
    const kind = kindOf(id); const base = kind && suggesting ? spotChoices(kind, id) : [];
    const extra = (menus.get(id) ?? []).map(item => ({ id: `${item.command}:${item.label}`, label: item.label, icon: item.icon, cost: item.cost, note: item.note, allowed: item.allowed,
      confirm: () => begin(ctx, item.command, item.chosen) }));
    return { base, extra, all: [...base, ...extra].map(choice => ({ ...choice, confirm: () => { setPending(null); choice.confirm(); } })) };
  };
  const openMenu = (id: string, element?: Element) => {
    if (suppressBoardClick.current) return;
    const { base, extra, all } = choicesAt(id);
    // One base piece alone keeps the usual menu with its cost.
    if (!extra.length && base.length === 1) { selectPlacement(base[0]!.id as PendingPlacement['kind'], id); return; }
    const box = element ?? document.querySelector(`[data-vertex-id="${id}"], [data-edge-id="${id}"]`);
    if (!box || !all.length) return;
    const { top, bottom } = box.getBoundingClientRect();
    setPending({ kind: 'settlement', id, x: center(box.getBoundingClientRect()).x, y: top, bottom, choices: all });
  };
  // An open menu follows the game: a reply that arrives late changes what it offers.
  const shownPending = pending?.choices ? { ...pending, choices: choicesAt(pending.id).all } : pending;
  const soonest = Math.min(game.deadline ?? Infinity, ...game.pending.map(decision => decision.deadline ?? Infinity));

  return <main className="game-screen" onContextMenu={event => event.preventDefault()} onDragStart={event => event.preventDefault()}>
    <header className="hud-top">
      <button className="hud-menu" aria-label="Table menu" title={withShortcut('Table menu', 'menu')} onClick={toggleMenu}>
        <img src={GAME_ART.settings} alt=""/>
      </button>
      <button className="hud-menu" aria-label="Guide" title={withShortcut('Guide', 'guide')} aria-expanded={guideOpen} onClick={toggleGuide}><BookOpen/></button>
      <button className="hud-menu" aria-label={audioOn ? 'Mute sound' : 'Unmute sound'} aria-pressed={!audioOn}
        title={withShortcut(audioOn ? 'Mute sound' : 'Unmute sound', 'mute')} onClick={toggleAudio}>{audioOn ? <Volume2/> : <VolumeX/>}</button>
      <button className="hud-menu" aria-label="Full screen" title="Full screen" onClick={() => document.fullscreenElement
        ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.()}><Maximize/></button>
      <button className="hud-menu dice-stats-toggle" aria-label="Dice rolls" title="Dice rolls" aria-expanded={statsOpen}
        onClick={toggleStats}><ChartColumn/>{rollCount > rollsSeen && <span className="hud-dot" aria-hidden/>}</button>
      <div className="hud-location"><small>{snapshot.sandbox ? 'SANDBOX MAP' : 'PLAYING ON'}</small><strong>{mapName}</strong></div>
      {snapshot.spectator && <div className="hud-watching" role="status">Watching</div>}
      <div className="hud-turn"><small>THE CURRENT TURN</small><strong>{game.phase === 'finished'
        ? `${game.players.find(player => player.id === game.winner)?.name} wins`
        : `${game.players[game.turn]?.name}'s turn`}</strong>
        {game.partnerOf !== undefined && game.phase !== 'finished' && <small className="paired-tag">Paired with {game.players[game.partnerOf]?.name}</small>}</div>
      <div className="hud-dice">{game.dice
        ? <><span>⚄</span> {game.dice[0]} + {game.dice[1]} = {diceTotal}</>
        : (COPY as Record<string, string>)[game.phase] ?? game.phase}</div>
    </header>
    <section className="board-stage" onPointerDown={pointerDown} onPointerMove={pointerMove}
      onPointerUp={pointerUp} onPointerCancel={pointerUp}
      onWheel={event => { event.preventDefault(); changeZoom(event.deltaY < 0 ? CAMERA.zoomStep : 1 / CAMERA.zoomStep); }}>
      {paused && <div className="pause-banner">Game paused while a player is disconnected. {isHost && 'Choose their seat to allow a replacement.'}</div>}
      {/* Prompts stack in one column so a module prompt never covers the robber or discard choices. */}
      <div className="phase-popovers">
      {game.partnerOf !== undefined && isTurn && game.phase === 'action' && <div className="phase-popover partner-prompt" role="status">
        <p>You are the paired player this turn. Build or trade with the bank, then end your turn. There is no roll and no player trading.</p>
      </div>}
      {freeRoadsNow(game, isTurn) && <div className="phase-popover" role="status" aria-label="Free roads">
        {freeRoadStatus(Math.max(freeRoadTotal.current, game.freeRoads) - game.freeRoads + 1, Math.max(freeRoadTotal.current, game.freeRoads))}</div>}
      {game.phase === 'robber' && isTurn && robberHex && <div className="phase-popover robber-victims" role="dialog" aria-label="Choose a player to rob">
        <p>Choose a player to rob</p>
        <div className="robber-victim-list">{robberCandidates(robberHex).map(player =>
          <button key={player.id} className="btn-secondary" aria-label={`Rob ${player.name}`}
            onClick={() => { act({ type: 'moveRobber', hex: robberHex, victim: player.id }); setRobberHex(null); }}>
            <span className="player-avatar" style={{ '--player-color': player.color } as CSSProperties}>{player.name[0]?.toUpperCase()}</span>
            {player.name}<small>{player.resourceCount} {player.resourceCount === 1 ? 'card' : 'cards'}</small></button>)}</div>
        <button className="text-link" onClick={() => setRobberHex(null)}>Pick another hex</button>
      </div>}
      {game.phase === 'discard' && owedDiscard && <div className="phase-popover discard-controls" role="dialog" aria-label="Discard cards">
        <p><strong>{COPY.discardCards} ({sumHand(discard)}/{owedDiscard.count})</strong></p>
        <p className="discard-hint">Click cards in your hand to choose them. Click a chosen card to put it back.</p>
        <div className="discard-staged">{game.cardTypes.filter(card => amount(discard, card.id) > 0).map(card =>
          <button key={card.id} className="resource" aria-label={`Keep ${cardLabel(card.id)}`}
            onClick={() => setDiscard(hand => ({ ...hand, [card.id]: amount(hand, card.id) - 1 }))}>
            <img src={cardAsset(card.id)} alt=""/><strong>{amount(discard, card.id)}</strong></button>)}</div>
        <button className="btn-primary discard-confirm" aria-label="Confirm discard" disabled={sumHand(discard) !== owedDiscard.count}
          onClick={() => act({ type: 'discard', cards: discard })}><Check/></button>
      </div>}
      <div className="module-prompts"><ActionPrompt ctx={ctx} show="list"/></div>
      </div>
      <ActionPrompt ctx={ctx} show="cards"/>
      {error && <div className="game-error" role="alert">{error}</div>}
      <div ref={cameraElement} className="board-camera" style={{ '--pan-x': `${camera.x}px`,
        '--pan-y': `${camera.y}px`, '--zoom': camera.zoom } as CSSProperties}>
        <Board board={game.board} players={game.players} legal={game.legal} mode={mode}
          selected={pending?.choices ? null : pending} viewerId={snapshot.viewerId}
          onVertex={id => selectPlacement(mode === 'city' ? 'city' : 'settlement', id)}
          onEdge={id => selectPlacement('road', id)}
          onHex={id => selectPlacement('robber', id)}
          onPlace={(kind, id) => place({ kind, id })}
          onOwnedSettlement={id => selectPlacement('city', id)}
          suggest={suggest} onSuggest={(_kind, id) => openMenu(id)}
          tileArt={Object.assign({}, ...modules.map(module => module.tileArt?.(ctx)))}
          layers={<>{modules.map(module => <g key={module.id}>{module.boardLayers?.(ctx)}</g>)}
            {!mode && <ActionAnchors ctx={ctx} menus={menus} onOpen={openMenu}/>}<ActionTargets ctx={ctx}/></>}/>
      </div>
      <div className="board-zoom" onPointerDown={event => event.stopPropagation()}>
        <button aria-label="Zoom in" title={withShortcut('Zoom in', 'zoomIn')} onClick={() => changeZoom(CAMERA.zoomStep)}><Plus/></button>
        <button aria-label="Zoom out" title={withShortcut('Zoom out', 'zoomOut')} onClick={() => changeZoom(1 / CAMERA.zoomStep)}><Minus/></button>
        <button aria-label="Reset board view" title={withShortcut('Reset board view', 'resetView')} onClick={resetView}><LocateFixed/></button>
      </div>
      <button className={`dice-display ${game.phase === 'roll' && isTurn && !paused ? 'dice-rollable' : ''}`}
        key={`${game.dice?.join('-') ?? 'idle'}-${game.lastEvent}`}
        aria-label={game.phase === 'roll' && isTurn ? 'Roll dice' : 'Dice result'}
        title={game.phase === 'roll' && isTurn ? withShortcut('Roll dice', 'roll') : undefined}
        disabled={game.phase !== 'roll' || !isTurn || paused}
        onPointerDown={event => event.stopPropagation()}
        onClick={() => act({ type: 'roll' })}>
        <img src={DICE_ASSETS[dice[0]!]} alt=""/>
        <img src={DICE_ASSETS[dice[1]!]} alt=""/>
        {dice[2] !== undefined && <img className="event-die" src={eventDieArt(dice[2])} alt="Event die"/>}
      </button>
    </section>
    <Sidebar snapshot={snapshot} game={game} isHost={isHost} ctx={ctx} send={send} clockOffset={clockOffset}
      deadline={Number.isFinite(soonest) ? soonest : undefined}
      alert={isTurn || game.pending.some(decision => decision.player === snapshot.viewerId && decision.deadline !== undefined)}/>
    {!snapshot.spectator && <Dock snapshot={snapshot} game={game} self={self} isTurn={isTurn} mode={mode} setMode={setMode}
      tradeOpen={tradeOpen} toggleTrade={toggleTrade}
      confirmKnight={card => { const box = card.getBoundingClientRect();
        setDevelopmentChoice(null); setTradeOpen(false); setPending(null); setKnightConfirm({ x: box.left + box.width / 2, top: box.top }); }}
      startTrade={startTrade} act={act} ctx={ctx} menus={menus} openMenu={openMenu}
      discard={game.phase === 'discard' && owedDiscard ? { staged: discard, stage: card => setDiscard(hand =>
        sumHand(hand) < (owedDiscard.count ?? 0) ? { ...hand, [card]: amount(hand, card) + 1 } : hand) } : undefined}
      chooseDevelopment={card => { setDevelopmentChoice(card); setDevelopmentPick([]); setTradeOpen(false); setPending(null); }}/>}
    {knightConfirm && <div className="phase-popover knight-confirm" role="dialog" aria-label={KNIGHT_COPY.title}
      style={{ '--anchor-x': `${knightConfirm.x}px`, '--anchor-top': `${knightConfirm.top}px` } as CSSProperties}>
      <p>{KNIGHT_COPY.question}</p>
      <div className="knight-confirm-actions">
        <button className="btn-primary" autoFocus onClick={() => { setKnightConfirm(null); act({ type: 'playDevelopment', card: 'knight' }); }}>{KNIGHT_COPY.confirm}</button>
        <button className="btn-secondary" onClick={() => setKnightConfirm(null)}>{KNIGHT_COPY.cancel}</button>
      </div>
    </div>}
    {shownPending && shownPending.choices?.length !== 0 && <PlacementMenu pending={shownPending} game={game} self={self} allowed={pendingAllowed} confirm={confirmPlacement}/>}
    {tableInfoOpen && <div className="table-menu" role="dialog" aria-label="Table menu">
      <button className="icon-button close-dialog" aria-label="Close table menu" onClick={() => setTableInfoOpen(false)}><X/></button>
      <span className="section-kicker">Table menu</span><h2>{mapName}</h2>
      <p>{snapshot.sandbox ? 'Explore builds, cards, trades, and maps at your own pace.' : `Room ${snapshot.roomId} · First to ${game.targetScore} points · Discard above ${game.settings.discardLimit} cards`}</p>
      <div className="sound-settings">
        <button className="btn-secondary sound-toggle" aria-pressed={!audioOn} onClick={toggleAudio}>
          {audioOn ? <Volume2/> : <VolumeX/>}{audioOn ? 'Sound on' : 'Muted'}</button>
        <label className="volume-field">Volume<input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)}
          disabled={!audioOn} aria-valuetext={`${Math.round(volume * 100)}%`}
          onChange={event => { const next = Number(event.target.value) / 100; setSoundVolume(next); setVolume(next); }}
          onPointerUp={() => playSound('cardLand')}/></label>
      </div>
      {snapshot.sandbox ? <div className="sandbox-tools">
        <button className="btn-secondary" onClick={() => send({ type: 'sandbox', command: 'refill' })}>Refill resources</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode(null); send({ type: 'sandbox', command: 'roll' }); }}>Next roll</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode('robber'); send({ type: 'sandbox', command: 'robber' }); setTableInfoOpen(false); }}>Move robber</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode(null); send({ type: 'sandbox', command: 'reset' }); }}>Reset table</button>
        <button className="btn-secondary" onClick={() => { setPending(null); setMode(null); send({ type: 'sandbox', command: 'reset', newSeed: true }); }}>Shuffle map</button>
        <button className="btn-secondary sandbox-leave" onClick={leaveSandbox}>Leave sandbox</button>
      </div> : <button className="btn-secondary menu-action" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>Copy invite link<Copy/></button>}
      {!!snapshot.replays?.length && <div className="past-games">
        <span className="section-kicker">Finished games</span>
        {[...snapshot.replays].reverse().map(entry => <button key={entry.id} className="btn-secondary menu-action"
          onClick={() => { setResultsId(entry.id); setTableInfoOpen(false); }}>{entry.winner} won · results</button>)}
      </div>}
      <a className="text-link" href={RULES_URL} target="_blank" rel="noreferrer">Read the rules<ArrowUpRight/></a>
    </div>}
    {shownResults !== null && replayId === null && <EndScreen replayId={shownResults} record={records[shownResults]} requestReplay={requestReplay}
      canRematch={isHost && !snapshot.sandbox && game.phase === 'finished' && shownResults === latestReplay?.id}
      rematch={() => { send({ type: 'rematch' }); setResultsId(null); }}
      watch={() => setReplayId(shownResults)}
      close={() => { setResultsId(null); setClosedResults(shownResults); }}/>}
    {replayId !== null && records[replayId] && <ReplayViewer record={records[replayId]} snapshot={snapshot} close={() => setReplayId(null)}/>}
    {guideOpen && <div className="table-menu guide-panel" role="dialog" aria-label="Guide">
      <button className="icon-button close-dialog" aria-label="Close guide" onClick={() => setGuideOpen(false)}><X/></button>
      <span className="section-kicker">Guide</span><h2>Keyboard shortcuts</h2>
      <dl className="shortcut-list">{SHORTCUTS.map(shortcut => <div key={shortcut.id}>
        <dt>{shortcut.keycaps.map(keycap => <kbd key={keycap}>{keycap}</kbd>)}</dt><dd>{shortcut.label}</dd>
      </div>)}</dl>
      <a className="text-link" href={RULES_URL} target="_blank" rel="noreferrer">Read the rules<ArrowUpRight/></a>
    </div>}
    {statsOpen && <div className="table-menu dice-stats-panel" role="dialog" aria-label="Dice rolls">
      <button className="icon-button close-dialog" aria-label="Close dice rolls" onClick={() => setStatsOpen(false)}><X/></button>
      <DiceStats counts={snapshot.diceCounts ?? {}}/>
    </div>}
    {game.phase === 'action' && tradeOpen && <TradePanel game={game} self={self} isTurn={isTurn} draft={draft}
      setDraft={update => setDraftState(update)} close={() => setTradeOpen(false)} act={act}
      extras={menus.get(TRADE) ?? []} take={item => begin(ctx, item.command, item.chosen)}/>}
    <TradeOffer snapshot={snapshot} game={game} self={self} act={act}/>
    {developmentChoice && <DevelopmentPicker game={game} choice={developmentChoice} picks={developmentPick}
      setPicks={setDevelopmentPick} close={() => setDevelopmentChoice(null)} play={playChosenDevelopment}/>}
    {flights.map(card => <div className="resource-flight" key={card.id} data-flight-id={card.id}
      style={{ left: card.x, top: card.y, '--flight-x': `${card.dx}px`, '--flight-y': `${card.dy}px`, animationDelay: `${card.delay}ms` } as CSSProperties}>
      <img src={card.asset ?? (card.resource ? cardAsset(card.resource) : GAME_ART.resourceBack)} alt=""/>
    </div>)}
  </main>;
}
