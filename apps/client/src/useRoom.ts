import { useEffect, useRef, useState } from 'react';
import { Client, CloseCode, ErrorCode, Room } from '@colyseus/sdk';
import type { Action, GameRecord } from '@hex/rules';
import { DEVELOPMENT_ASSETS, GAME_ART, SERVER_URL } from './constants';
import { completeSnapshot, type SentSnapshot } from './snapshot';
import { cuesBetween } from './cues';
import { playSound, playSounds, type SoundCue } from './sound';
import type { ConnectionMode, FlyingCard, ResourceMotion, SelfPlayer, Snapshot } from './types';

export const STORAGE = { name: 'hex-harbor:name', token: (id: string) => `hex-harbor:${id}` };
/** `landingFraction`: share of the flight after which the card reaches its slot (the rest is the fade). */
export const FLIGHT = { durationMs: 1050, staggerMs: 110, maxCardsPerEvent: 8, landingFraction: .7 } as const;
/** After a dropped connection the browser takes its seat back by itself: it tries at once, then ever less often, for as long as this. */
const RECONNECT = { firstWaitMs: 400, longestWaitMs: 5000, giveUpMs: 5 * 60_000, answerMs: 4000 } as const;
/** An error message goes away by itself after this long. */
const ERROR_MS = 7000;
/** The server is there and says no: the room is gone, or the seat was given to someone else. Trying again cannot help. */
const codeOf = (cause: unknown) => Number((cause as { code?: unknown } | undefined)?.code);
const refused = (cause: unknown) => { const code = codeOf(cause); return code >= ErrorCode.MATCHMAKE_NO_HANDLER && code <= ErrorCode.APPLICATION_ERROR || code === CloseCode.WITH_ERROR; };
/** Games live in the server's memory only. */
const GONE = 'This table is closed. The server was restarted, or nobody was at the table for a while.';
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const client = new Client(SERVER_URL);
const TURN_TITLE_PREFIX = 'Your turn · ';
/** Marks a background tab's title until the player looks at it again. */
function alertTurnInTitle() {
  if (document.title.startsWith(TURN_TITLE_PREFIX)) return;
  const original = document.title;
  document.title = TURN_TITLE_PREFIX + original;
  document.addEventListener('visibilitychange', () => { document.title = original; }, { once: true });
}
export const center = (rect: DOMRect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
/** Where flights start and land; hex groups hold the number token, so their box sits on the tile. */
const FLIGHT_TARGETS = {
  hex: (id: string) => `[data-hex-id="${id}"]`,
  playerHand: (id: string) => `[data-player-hand="${id}"]`,
  bankCard: (card: string) => `[data-bank-resource="${card}"]`,
  bank: '[data-bank]',
  bankDevelopment: '[data-bank-development]',
  selfCard: (card: string) => `[data-self-resource="${card}"]`,
  selfDevelopment: '.development-cards > :last-child',
  selfDevelopmentArea: '.development-cards'
} as const;
/** One batch of identical cards travelling from a source element to a destination selector. */
interface FlightRequest { source: Element | null; destination: string; count: number; resource?: string; assets?: string[] }
const developmentCounts = (snapshot: Snapshot) => new Map((snapshot.game?.players ?? []).map(player => [player.id,
  player.id === snapshot.viewerId ? (player as SelfPlayer).development?.length ?? 0 : player.developmentCount ?? 0]));

/** The connection to a room: the live snapshot, errors, and the card flights the server asks for. */
export function useRoom() {
  const [room, setRoom] = useState<Room>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  /** Counts what the player asked for (join, leave), so that a retry for an earlier table stops. */
  const visit = useRef(0);
  const [flights, setFlights] = useState<FlyingCard[]>([]);
  const [clockOffset, setClockOffset] = useState(0);
  const viewerIdRef = useRef('');
  const turnOwnerRef = useRef<string | undefined>(undefined);
  const nextFlightId = useRef(0);
  const developmentRef = useRef<Map<string, number>>(undefined);
  /** Records of finished games by replay id, fetched on demand (they are large). */
  const [records, setRecords] = useState<Record<number, GameRecord>>({});

  /** Turns requests into sprites on the next frame, after the hand that receives them has rendered. */
  const launch = (requests: () => FlightRequest[]) => requestAnimationFrame(() => {
    const created: FlyingCard[] = [];
    for (const request of requests()) {
      const destination = document.querySelector(request.destination);
      if (!request.source || !destination) continue;
      const from = center(request.source.getBoundingClientRect());
      const to = center(destination.getBoundingClientRect());
      for (let index = 0; index < Math.min(request.count, FLIGHT.maxCardsPerEvent); index++) {
        created.push({ id: nextFlightId.current++, resource: request.resource, asset: request.assets?.[index],
          x: from.x, y: from.y, dx: to.x - from.x, dy: to.y - from.y,
          source: request.source, destination: request.destination, delay: index * FLIGHT.staggerMs });
      }
    }
    if (!created.length) return;
    playSound('deal');
    // A card lands in the viewer's own hand with a soft card sound, timed to the end of its flight.
    for (const card of created) if (card.destination.startsWith('[data-self') || card.destination.startsWith(FLIGHT_TARGETS.selfDevelopmentArea))
      window.setTimeout(() => playSound('cardLand'), card.delay + FLIGHT.durationMs * FLIGHT.landingFraction);
    setFlights(current => [...current, ...created]);
    const ids = new Set(created.map(card => card.id));
    window.setTimeout(() => setFlights(current => current.filter(card => !ids.has(card.id))),
      FLIGHT.durationMs + FLIGHT.staggerMs * FLIGHT.maxCardsPerEvent);
  });

  /** Development cards are hidden, so their flights come from the viewer's own snapshot, not the server. */
  const flyBoughtDevelopments = (data: Snapshot) => {
    const previous = developmentRef.current;
    const counts = developmentCounts(data);
    developmentRef.current = data.game ? counts : undefined;
    if (!previous) return;
    const requests: FlightRequest[] = [];
    for (const [playerId, count] of counts) {
      const gained = count - (previous.get(playerId) ?? count);
      if (gained <= 0) continue;
      const isViewer = playerId === data.viewerId;
      const cards = isViewer ? (data.game!.players.find(player => player.id === playerId) as SelfPlayer).development.slice(-gained) : [];
      requests.push({ source: null, count: gained,
        destination: isViewer ? FLIGHT_TARGETS.selfDevelopment : FLIGHT_TARGETS.playerHand(playerId),
        assets: isViewer ? cards.map(card => DEVELOPMENT_ASSETS[card] ?? GAME_ART.developmentBack)
          : Array.from({ length: gained }, () => GAME_ART.developmentBack) });
    }
    if (requests.length) launch(() => requests.map(request => ({ ...request,
      source: document.querySelector(FLIGHT_TARGETS.bankDevelopment),
      destination: document.querySelector(request.destination) ? request.destination
        : request.destination === FLIGHT_TARGETS.selfDevelopment ? FLIGHT_TARGETS.selfDevelopmentArea : request.destination })));
  };

  const send = (command: object) => room?.send('command', command);
  // Browser tests (`vite build --mode e2e`) fast-forward a game through this; production builds drop it.
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') (window as unknown as { hexSend?: typeof send }).hexSend = send;
  const act = (action: Action | object) => send({ type: 'action', action });
  const leave = () => { visit.current++; void room?.leave(); setRoom(undefined); setSnapshot(undefined); setRecords({}); setReconnecting(false); setError(''); };
  useEffect(() => {
    if (!error || !room) return; // the menu keeps its message until the player does something
    const timer = setTimeout(() => setError(''), ERROR_MS);
    return () => clearTimeout(timer);
  }, [error, room]);
  // A device that slept or changed networks may hold a dead connection without knowing: ask, and drop it when no answer comes.
  useEffect(() => {
    if (!room) return;
    let waiting: number | undefined;
    const check = () => {
      if (document.hidden || !room.connection.isOpen) return;
      window.clearTimeout(waiting);
      waiting = window.setTimeout(() => room.connection.close(CloseCode.MAY_TRY_RECONNECT), RECONNECT.answerMs); // with this code the SDK does not wait for the other side to say goodbye
      room.ping(() => window.clearTimeout(waiting));
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => { window.clearTimeout(waiting); document.removeEventListener('visibilitychange', check); window.removeEventListener('online', check); };
  }, [room]);
  const requestReplay = (id: number) => { if (!records[id]) send({ type: 'getReplay', id }); };

  async function connect(connectionMode: ConnectionMode, name: string, roomCode: string) {
    setError('');
    const mine = ++visit.current;
    try {
      // A blank name is sent as is: the server gives the player a generated one.
      const cleanName = name.trim();
      if (cleanName) localStorage.setItem(STORAGE.name, cleanName);
      const id = roomCode.trim();
      const joined = connectionMode === 'create' || connectionMode === 'sandbox'
        ? await client.create('game', { name: cleanName, sandbox: connectionMode === 'sandbox' })
        : await client.joinById(id, connectionMode === 'watch' ? { spectate: true } : {
          name: cleanName,
          ...(connectionMode === 'reconnect' ? { token: localStorage.getItem(STORAGE.token(id)) } : {})
        });
      if (mine !== visit.current) { void joined.leave(); return; }
      history.replaceState(null, '', `?room=${joined.roomId}`);
      enter(joined, mine, connectionMode === 'watch');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join room');
    }
  }

  /** Takes the lost seat back. The table stays on the screen meanwhile; the first snapshot brings it up to date. */
  async function reconnect(id: string, mine: number, watching: boolean) {
    setReconnecting(true);
    let wait: number = RECONNECT.firstWaitMs, reason = '';
    for (const start = Date.now(); !reason && Date.now() - start < RECONNECT.giveUpMs; wait = Math.min(wait * 2, RECONNECT.longestWaitMs)) {
      await pause(wait);
      if (mine !== visit.current) return;
      try {
        const joined = await client.joinById(id, watching ? { spectate: true } : { token: localStorage.getItem(STORAGE.token(id)), name: localStorage.getItem(STORAGE.name) ?? '' });
        if (mine !== visit.current) { void joined.leave(); return; }
        setReconnecting(false);
        enter(joined, mine, watching);
        return;
      } catch (cause) { if (refused(cause)) reason = codeOf(cause) === ErrorCode.MATCHMAKE_INVALID_ROOM_ID ? GONE : `Connection lost. ${(cause as Error).message}. Rejoin using this room code.`; }
    }
    if (mine !== visit.current) return;
    setReconnecting(false);
    setRoom(undefined);
    setError(reason || 'Connection lost. Rejoin using this room code.');
  }

  /** Listens to a room that let the player in. */
  function enter(joined: Room, mine: number, watching: boolean) {
    developmentRef.current = undefined;
    joined.reconnection.enabled = false; // the SDK's own way needs the server to hold the session; the seat token does not
    setRoom(joined);
    joined.onMessage('identity', (data: { token: string; roomId: string }) =>
      localStorage.setItem(STORAGE.token(data.roomId), data.token));
    let latest: Snapshot | undefined, silentMove = false;
    joined.onMessage('snapshot', (sent: SentSnapshot) => {
      const before = latest, data = latest = completeSnapshot(sent, before), cues = cuesBetween(before, data);
      playSounds(cues);
      silentMove = !cues.length;
      viewerIdRef.current = data.viewerId;
      const turnOwner = data.game?.players[data.game.turn]?.id;
      if (turnOwner === data.viewerId && turnOwnerRef.current !== data.viewerId && document.hidden) alertTurnInTitle();
      turnOwnerRef.current = turnOwner;
      setClockOffset(data.serverNow - Date.now());
      setSnapshot(data);
      flyBoughtDevelopments(data);
    });
    joined.onMessage('resourceMotion', (motions: ResourceMotion[]) => launch(() => motions.map(motion => ({
      source: document.querySelector(motion.sourceHex ? FLIGHT_TARGETS.hex(motion.sourceHex)
        : motion.sourcePlayer ? FLIGHT_TARGETS.playerHand(motion.sourcePlayer)
          : motion.resource ? FLIGHT_TARGETS.bankCard(motion.resource) : FLIGHT_TARGETS.bank)
        ?? (motion.sourceHex || motion.sourcePlayer ? null : document.querySelector(FLIGHT_TARGETS.bank)),
      destination: motion.toPlayer === viewerIdRef.current && motion.resource
        ? FLIGHT_TARGETS.selfCard(motion.resource) : FLIGHT_TARGETS.playerHand(motion.toPlayer),
      count: motion.count, resource: motion.resource
    }))));
    joined.onMessage('error', (data: { message: string }) => { setError(data.message); playSound('refused'); });
    joined.onMessage('replay', (data: { id: number; record: GameRecord }) => setRecords(current => ({ ...current, [data.id]: data.record })));
    // The snapshot before this says what changed on the table (`cues.ts`); this names the moves it does not show.
    joined.onMessage('gameCue', (data: { action: Action['type'] }) => {
      const cues: Partial<Record<Action['type'], SoundCue>> = {
        acceptTrade: 'trade', bankTrade: 'bank', cancelTrade: 'withdraw', buyDevelopment: 'card', playDevelopment: 'card', discard: 'discard'
      };
      const cue = cues[data.action] ?? (!silentMove ? undefined : data.action === 'endTurn' ? 'pass' : 'tap');
      if (cue) playSound(cue);
    });
    joined.onLeave(code => {
      if (mine !== visit.current) return; // the player left
      if (code !== CloseCode.CONSENTED) { void reconnect(joined.roomId, mine, watching); return; }
      setRoom(undefined);
      setError('Connection lost: your seat was opened in another tab or device. Rejoin using this room code.');
    });
    joined.send('command', { type: 'hello', changesOnly: true });
  }
  return { room, snapshot, error, reconnecting, setError, flights, clockOffset, send, act, leave, connect, records, requestReplay };
}
