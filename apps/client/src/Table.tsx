import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';
import { COST, GAME_RULES, amount, emptyHand, sumHand, type GameRecord, type Hand } from '@hex/rules';
import { ActionAnchors, ActionPrompt, ActionTargets, DEVELOPMENT, TRADE, begin, cancelPick, menusFor, pickIsStale } from './actions';
import { Board } from './Board';
import { eventDieArt } from './art';
import { BUILD_ASSETS, DICE_ASSETS, freeRoadStatus } from './constants';
import { Dock, SHORTCUTS, heldCards, canBuild, freeRoadsNow, canBuyDevelopment, canEndTurn, canTrade, withShortcut, type ShortcutId } from './Dock';
import { DevelopmentPicker, developmentReady, type DevelopmentChoice } from './DevelopmentPicker';
import { clientModulesFor, type ModuleContext, type SpotChoice, type SpotKind } from './modules';
import { EndScreen } from './EndScreen';
import { FlyingCards } from './FlyingCards';
import { GameLog } from './GameLog';
import { TurnPrompt, waitingFor } from './TurnPrompt';
import { IsletBubbles } from './Bubbles';
import { Islets } from './Islets';
import { playerInfo } from './isletFacts';
import { ReplayViewer } from './ReplayViewer';
import { PlacementMenu } from './PlacementMenu';
import { seaLayout } from './seaLayout';
import { playSound, setSoundEnabled, soundEnabled } from './sound';
import { TableHand } from './TableHand';
import { Tabletop } from './Tabletop';
import { TableSeats } from './TableSeats';
import { DiceStatsPanel, GuidePanel, TableMenu } from './TableMenu';
import { DiscardPrompt, KnightConfirm, RobberVictims } from './TablePrompts';
import { TopBar } from './TopBar';
import { TradeOffer } from './TradeOffer';
import { usePaid } from './motion';
import { TradePanel, type TradeDraft } from './TradePanel';
import { useCamera } from './useCamera';
import { center } from './useRoom';
import type { BuildMode, FlyingCard, Panel, PendingPlacement, SelfPlayer, Snapshot, VisibleGame } from './types';

const DICE_IDLE: readonly number[] = [1, GAME_RULES.diceSides];
/** Remembers in this browser whether the table is shown flat or in 3D. */
const VIEW_KEY = 'hex-harbor:view';
/** How long the notice stays that this browser has no 3D. */
const NOTICE_MS = 6000;
const TYPING_TARGET = 'input:not([type="range"]), select, textarea, [contenteditable="true"]';

interface Props {
  snapshot: Snapshot; game: VisibleGame; error: string; flights: FlyingCard[]; clockOffset: number;
  send: (command: object) => void; act: (action: object) => void; leave: () => void;
  records: Record<number, GameRecord>; requestReplay: (id: number) => void;
}

/** The game screen: owns the board camera, placement mode and the panels that hang off it. */
export function Table({ snapshot, game, error, flights, clockOffset, send, act, leave, records, requestReplay }: Props) {
  const self = game.players.find(player => player.id === snapshot.viewerId) as SelfPlayer | undefined;
  const isTurn = game.players[game.turn]?.id === snapshot.viewerId;
  const isHost = snapshot.hostId === snapshot.viewerId;
  const paused = game.players.some(player => !player.connected);
  const opponents = game.players.filter(player => player.id !== snapshot.viewerId);
  const owedDiscard = game.pending.find(decision => decision.kind === 'discard' && decision.player === snapshot.viewerId);
  const [mode, setMode] = useState<BuildMode>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const ownSeat = Math.max(0, game.players.findIndex(player => player.id === snapshot.viewerId));
  const sitters = game.players.map((_, i) => { const seat = (ownSeat + i) % game.players.length, { id, connected } = game.players[seat]!; return { seat, seen: connected && id !== snapshot.viewerId }; });
  const ctx: ModuleContext = { snapshot, game, viewerId: snapshot.viewerId, isTurn, act, mode, setMode, selection, setSelection };

  const menus = menusFor(ctx);
  useEffect(() => { if (pickIsStale(ctx)) cancelPick(ctx); });

  const [pending, setPending] = useState<PendingPlacement | null>(null);
  const [robberHex, setRobberHex] = useState<string | null>(null);
  const [robbed, setRobbed] = useState(false); // the choice is on its way to the server
  const [discard, setDiscard] = useState<Hand>(emptyHand(game.expansions));
  const [tradeOpen, setTradeOpen] = useState(false);
  const [draft, setDraft] = useState<TradeDraft>({ give: emptyHand(game.expansions), receive: emptyHand(game.expansions), receiveAny: false });
  const [developmentChoice, setDevelopmentChoice] = useState<DevelopmentChoice | null>(null);
  const [developmentPick, setDevelopmentPick] = useState<string[]>([]);
  const [audioOn, setAudioOn] = useState(soundEnabled());
  const toggleAudio = () => { const on = !soundEnabled(); setSoundEnabled(on); setAudioOn(on); }; // at once, so that the click that turns it on is heard
  /** The panel under the top bar: one at a time. */
  const [panel, setPanel] = useState<Panel | null>(null);
  const togglePanel = (wanted: Panel) => setPanel(open => open === wanted ? null : wanted);
  /** Results of a finished game: opened from the table menu, or shown by itself when the current game ends. */
  const [resultsId, setResultsId] = useState<number | null>(null);
  const [closedResults, setClosedResults] = useState<number | null>(null);
  const [replayId, setReplayId] = useState<number | null>(null);
  /** The game whose winner has had their paper: coming back from its replay throws no more. */
  const celebrated = useRef<number | null>(null);
  const latestReplay = snapshot.replays?.at(-1);
  const shownResults = resultsId ?? (game.phase === 'finished' && latestReplay && closedResults !== latestReplay.id ? latestReplay.id : null);
  const rollCount = Object.values(game.diceCounts).reduce((a, b) => a + b, 0);
  const [rollsSeen, setRollsSeen] = useState(rollCount);
  // Opening the chart marks every roll seen; a table reset clears the counts.
  if ((panel === 'stats' && rollsSeen !== rollCount) || rollCount < rollsSeen) setRollsSeen(rollCount);
  const [logOpen, setLogOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const lastEntry = game.log.at(-1)?.id ?? 0;
  const [entriesSeen, setEntriesSeen] = useState(lastEntry);
  if ((logOpen && entriesSeen !== lastEntry) || lastEntry < entriesSeen) setEntriesSeen(lastEntry);
  const [knightConfirm, setKnightConfirm] = useState<{ x: number; top: number } | null>(null);
  const [tabletop, setTabletop] = useState(() => localStorage.getItem(VIEW_KEY) === '3d');
  const [noTabletop, setNoTabletop] = useState(false);
  useEffect(() => { if (!noTabletop) return; const timer = setTimeout(() => setNoTabletop(false), NOTICE_MS); return () => clearTimeout(timer); }, [noTabletop]);
  const switchView = () => { setPending(null); setNoTabletop(false); setTabletop(!tabletop); localStorage.setItem(VIEW_KEY, tabletop ? '2d' : '3d'); };
  const camera = useCamera(() => { if (pending) setPending(null); }, tabletop);
  const hasInfo = game.players.some(player => playerInfo(ctx, player.id).length > 0);
  const layout = useMemo(() => seaLayout(Object.values(game.board.vertices), game.players.length, hasInfo, camera.size),
    [game.board.vertices, game.players.length, hasInfo, camera.size]);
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
  // Panels open and close from buttons, shortcuts and the game itself, so what is heard is that they do.
  const openPanels = [panel, logOpen, tradeOpen, developmentChoice, knightConfirm].filter(Boolean).length, panelsHeard = useRef(openPanels);
  useEffect(() => {
    if (openPanels !== panelsHeard.current) playSound(openPanels > panelsHeard.current ? 'open' : 'close');
    panelsHeard.current = openPanels;
  }, [openPanels]);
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

  const selectPlacement = (kind: PendingPlacement['kind'], id: string) => {
    if (camera.justDragged.current) return;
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
      if (candidates.length > 1) { setRobberHex(id); setRobbed(false); camera.reset(); } // so every islet is on screen
      else act({ type: 'moveRobber', hex: id, victim: candidates[0]?.id });
    }
    setPending(null);
  };
  const confirmPlacement = () => { if (pending) place(pending); };
  const toggleTrade = () => { setDevelopmentChoice(null); setTradeOpen(value => !value); };
  const startTrade = (card: string) => {
    setDevelopmentChoice(null);
    setDraft({ give: { ...emptyHand(game.expansions), [card]: 1 }, receive: emptyHand(game.expansions), receiveAny: false });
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
        else if (panel || tradeOpen || developmentChoice) {
          setPanel(null); setTradeOpen(false); setDevelopmentChoice(null);
        } else if (mode && ['roll', 'action'].includes(game.phase)) cancelPick(ctx);
        else return false;
        return true;
      case 'zoomIn': camera.zoomIn(); return true;
      case 'zoomOut': camera.zoomOut(); return true;
      case 'resetView': camera.reset(); return true;
      case 'tabletop': switchView(); return true;
      case 'menu': togglePanel('menu'); return true;
      case 'mute': toggleAudio(); return true;
      case 'guide': togglePanel('guide'); return true;
    }
  };
  const dice = game.dice ?? DICE_IDLE, paid = usePaid(game.board, game.dice, rollCount);
  const mapName = snapshot.maps.find(map => map.id === game.mapId)?.name;
  const modules = clientModulesFor(game.expansions);
  // Outside a build mode, a click on an empty spot offers every piece that fits there.
  const suggesting = !mode && isTurn && game.phase === 'action';
  const spotChoices = (kind: SpotKind, id: string): SpotChoice[] => {
    const { buildable } = game.legal;
    const base = (piece: 'settlement' | 'road' | 'city', label: string, legal: string[]): SpotChoice =>
      ({ id: piece, label, icon: BUILD_ASSETS[piece], cost: piece === 'road' && game.freeRoads ? {} : COST[piece], allowed: legal.includes(id), confirm: () => place({ kind: piece, id }) });
    if (kind === 'edge') return buildable.roads.includes(id) ? [base('road', 'Road', game.legal.roads)] : [];
    return [...buildable.settlements.includes(id) ? [base('settlement', 'Settlement', game.legal.settlements)] : [],
      ...buildable.cities.includes(id) ? [base('city', 'City', game.legal.cities)] : []];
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
    if (camera.justDragged.current) return;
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
  const deadline = Number.isFinite(soonest) ? soonest : undefined;

  // The islets of the players that can be robbed are the buttons.
  const movedRobber = game.phase === 'robber' && isTurn ? robberHex : null;
  const rob = movedRobber && !robbed ? { players: robberCandidates(movedRobber).map(player => player.id),
    pick: (victim: string) => { act({ type: 'moveRobber', hex: movedRobber, victim }); setRobbed(true); } } : undefined;

  const held = snapshot.spectator ? undefined : heldCards({ game, self, isTurn, startTrade, act, ctx, menus, openMenu,
    confirmKnight: card => { const box = card.getBoundingClientRect();
      setDevelopmentChoice(null); setTradeOpen(false); setPending(null); setKnightConfirm({ x: box.left + box.width / 2, top: box.top }); },
    discard: game.phase === 'discard' && owedDiscard ? { staged: discard, stage: card => setDiscard(hand =>
      sumHand(hand) < (owedDiscard.count ?? 0) ? { ...hand, [card]: amount(hand, card) + 1 } : hand) } : undefined,
    chooseDevelopment: card => { setDevelopmentChoice(card); setDevelopmentPick([]); setTradeOpen(false); setPending(null); } });
  const confirmDiscard = () => act({ type: 'discard', cards: discard });
  const mayRoll = game.phase === 'roll' && isTurn, roll = mayRoll && !paused ? () => act({ type: 'roll' }) : undefined;
  const pairedTurn = game.partnerOf !== undefined && isTurn && game.phase === 'action' ? 'Paired turn: build or trade with the bank, then end your turn.' : undefined;
  const freeRoads = freeRoadsNow(game, isTurn) ? freeRoadStatus(Math.max(freeRoadTotal.current, game.freeRoads) - game.freeRoads + 1, Math.max(freeRoadTotal.current, game.freeRoads)) : undefined;

  const tileArt: Record<string, string> = Object.assign({}, ...modules.map(module => module.tileArt?.(ctx)));
  const shownBoard = movedRobber ? { ...game.board, robber: movedRobber } : game.board;
  const seated = { ctx, isHost, send, clockOffset, justDragged: camera.justDragged, writing, toggleWriting: () => setWriting(value => !value), rob,
    deadline: paused ? undefined : deadline, alert: isTurn || game.pending.some(decision => decision.player === snapshot.viewerId && decision.deadline !== undefined) };
  const board = <Board board={shownBoard} players={game.players} legal={rob ? { ...game.legal, robberHexes: [] } : game.legal} mode={mode} skins={game.settings.skins}
    selected={pending?.choices ? null : pending} viewerId={snapshot.viewerId}
    onVertex={id => selectPlacement(mode === 'city' ? 'city' : 'settlement', id)}
    onEdge={id => selectPlacement('road', id)}
    onHex={id => selectPlacement('robber', id)}
    onPlace={(kind, id) => place({ kind, id })}
    onOwnedSettlement={id => selectPlacement('city', id)}
    suggest={suggest} onSuggest={(_kind, id) => openMenu(id)}
    frame={tabletop ? undefined : layout.frame} tileArt={tileArt} paid={paid}
    layers={<>{!tabletop && <Islets {...seated} layout={layout}/>}
      {modules.map(module => <g key={module.id}>{module.boardLayers?.(ctx)}</g>)}
      {!mode && <ActionAnchors ctx={ctx} menus={menus} onOpen={openMenu}/>}<ActionTargets ctx={ctx}/></>}/>;

  return <main className="game-screen" onContextMenu={event => event.preventDefault()} onDragStart={event => event.preventDefault()}>
    <TopBar snapshot={snapshot} game={game} mapName={mapName} audioOn={audioOn} toggleAudio={toggleAudio}
      panel={panel} togglePanel={togglePanel} unseenRolls={rollCount > rollsSeen}
      logOpen={logOpen} toggleLog={() => setLogOpen(value => !value)} unseenEvents={lastEntry > entriesSeen}/>
    {/* Spoken by screen readers while the log is closed: the last public event, and the last one only this player may know. */}
    <p className="last-event sr-only" role="status">{game.lastEvent}</p>
    <p className="sr-only" role="status">{game.log.filter(entry => entry.to).at(-1)?.text}</p>
    <section className="board-stage" {...camera.listeners}>
      {/* Prompts stack in one column so a module prompt never covers the robber or discard choices. */}
      <div className="phase-popovers">
      {!tabletop && pairedTurn && <div className="phase-popover partner-prompt" role="status">
        <p>{pairedTurn}</p>
      </div>}
      {!tabletop && freeRoads && <div className="phase-popover" role="status" aria-label="Free roads">
        {freeRoads}</div>}
      {rob && <RobberVictims tabletop={tabletop} cancel={() => setRobberHex(null)}/>}
      {!tabletop && game.phase === 'discard' && owedDiscard && <DiscardPrompt cardTypes={game.cardTypes} staged={discard} owed={owedDiscard.count}
        keep={card => setDiscard(hand => ({ ...hand, [card]: amount(hand, card) - 1 }))} confirm={confirmDiscard}/>}
      <div className="module-prompts"><ActionPrompt ctx={ctx} show="list"/></div>
      </div>
      <ActionPrompt ctx={ctx} show="cards"/>
      {(error || noTabletop) && <div className="game-error" role="alert">{error || 'This browser cannot show the 3D table, so the flat board is back.'}</div>}
      {tabletop && <Tabletop key={Object.values(game.settings.skins).join()} skins={game.settings.skins} board={shownBoard} tileArt={tileArt} sitters={sitters} camera={camera} dice={dice} roll={rollCount} paid={paid}
        fail={() => { setTabletop(false); setNoTabletop(true); }} parts={<>
          <TableSeats {...seated} board={shownBoard} upright={camera.upright}/>
          <TableHand game={game} upright={camera.upright} held={held} flights={flights} turn={waitingFor(game, snapshot.viewerId, !!rob)} freeRoads={freeRoads} pairedTurn={pairedTurn}
            deadline={paused ? undefined : deadline} clockOffset={clockOffset} mayRoll={mayRoll} roll={roll}/>
        </>}>{board}</Tabletop>}
      <div ref={camera.element} className="board-camera" style={camera.style}>
        {!tabletop && <>{board}<IsletBubbles ctx={ctx} layout={layout} send={send} writing={writing} close={() => setWriting(false)}/></>}
      </div>
      <div className="board-zoom" onPointerDown={event => event.stopPropagation()}>
        <button className="view-switch" aria-label={tabletop ? 'Show the flat board' : 'Show the 3D table'} title={withShortcut(tabletop ? 'Flat board' : '3D table', 'tabletop')} onClick={switchView}>{tabletop ? '2D' : '3D'}</button>
        {tabletop && <><button aria-label="Turn the table left" title="Turn the table left (or drag with the right button)" onClick={() => camera.turnBy(-1)}><RotateCcw/></button>
        <button aria-label="Turn the table right" title="Turn the table right (or drag with the right button)" onClick={() => camera.turnBy(1)}><RotateCw/></button></>}
        <button aria-label="Zoom in" title={withShortcut('Zoom in', 'zoomIn')} onClick={camera.zoomIn}><Plus/></button>
        <button aria-label="Zoom out" title={withShortcut('Zoom out', 'zoomOut')} onClick={camera.zoomOut}><Minus/></button>
        <button aria-label="Reset board view" title={withShortcut('Reset board view', 'resetView')} onClick={camera.reset}><LocateFixed/></button>
      </div>
      {!tabletop && <><TurnPrompt game={game} viewerId={snapshot.viewerId} robbing={!!rob} deadline={paused ? undefined : deadline} clockOffset={clockOffset}/>
      <button className={`dice-display ${roll ? 'dice-rollable' : ''}`}
        key={rollCount}
        aria-label={mayRoll ? 'Roll dice' : 'Dice result'}
        title={mayRoll ? withShortcut('Roll dice', 'roll') : undefined}
        disabled={!roll}
        onPointerDown={event => event.stopPropagation()}
        onClick={roll}>
        <img className="die" src={DICE_ASSETS[dice[0]!]} alt=""/>
        <img className="die" src={DICE_ASSETS[dice[1]!]} alt=""/>
        {dice[2] !== undefined && <img className="die event-die" src={eventDieArt(dice[2])} alt="Event die"/>}
      </button></>}
    </section>
    <GameLog game={game} roomId={snapshot.roomId} open={logOpen} writing={writing} quiet={tabletop}/>
    {!snapshot.spectator && <Dock snapshot={snapshot} game={game} self={self} isTurn={isTurn} mode={mode} setMode={setMode}
      tradeOpen={tradeOpen} toggleTrade={toggleTrade}
      act={act} ctx={ctx} menus={menus} cards={tabletop ? undefined : held} roll={tabletop ? roll : undefined}
      discard={tabletop && game.phase === 'discard' && owedDiscard ? { chosen: sumHand(discard), owed: owedDiscard.count ?? 0, confirm: confirmDiscard, putBack: () => setDiscard(emptyHand(game.expansions)) } : undefined}/>}
    {knightConfirm && <KnightConfirm at={knightConfirm} cancel={() => setKnightConfirm(null)}
      play={() => { setKnightConfirm(null); act({ type: 'playDevelopment', card: 'knight' }); }}/>}
    {shownPending && shownPending.choices?.length !== 0 && <PlacementMenu pending={shownPending} game={game} self={self} allowed={pendingAllowed} confirm={confirmPlacement}/>}
    {panel === 'menu' && <TableMenu snapshot={snapshot} game={game} mapName={mapName} audioOn={audioOn} toggleAudio={toggleAudio} close={() => setPanel(null)}
      send={send} leave={leave} startMode={next => { setPending(null); setMode(next); }}
      showResults={id => { setResultsId(id); setPanel(null); }}/>}
    {shownResults !== null && replayId === null && <EndScreen replayId={shownResults} record={records[shownResults]} requestReplay={requestReplay} celebrate={resultsId === null && celebrated.current !== shownResults}
      canRematch={isHost && !snapshot.sandbox && game.phase === 'finished' && shownResults === latestReplay?.id}
      rematch={() => { send({ type: 'rematch' }); setResultsId(null); }}
      watch={() => { celebrated.current = shownResults; setReplayId(shownResults); }}
      close={() => { setResultsId(null); setClosedResults(shownResults); }}/>}
    {replayId !== null && records[replayId] && <ReplayViewer record={records[replayId]} snapshot={snapshot} close={() => setReplayId(null)}/>}
    {panel === 'guide' && <GuidePanel game={game} close={() => setPanel(null)}/>}
    {panel === 'stats' && <DiceStatsPanel counts={game.diceCounts} close={() => setPanel(null)}/>}
    {game.phase === 'action' && tradeOpen && <TradePanel game={game} self={self} isTurn={isTurn} draft={draft}
      setDraft={setDraft} close={() => setTradeOpen(false)} act={act}
      extras={menus.get(TRADE) ?? []} take={item => begin(ctx, item.command, item.chosen)}/>}
    <TradeOffer snapshot={snapshot} game={game} self={self} act={act}/>
    {developmentChoice && <DevelopmentPicker game={game} choice={developmentChoice} picks={developmentPick}
      setPicks={setDevelopmentPick} close={() => setDevelopmentChoice(null)} play={playChosenDevelopment}/>}
    {!tabletop && <FlyingCards flights={flights}/>}
  </main>;
}
