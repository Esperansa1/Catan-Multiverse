import { useRef, useState } from 'react';
import { Client, Room } from '@colyseus/sdk';
import type { Action } from '@hex/rules';
import { SERVER_URL } from './constants';
import { playSound, type SoundCue } from './sound';
import type { ConnectionMode, FlyingCard, ResourceMotion, Snapshot } from './types';

export const STORAGE = { name: 'hex-harbor:name', token: (id: string) => `hex-harbor:${id}` };
const FLIGHT = { durationMs: 1050, staggerMs: 110, maxCardsPerEvent: 8 } as const;
const client = new Client(SERVER_URL);
const center = (rect: DOMRect) => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });

/** The connection to a room: the live snapshot, errors, and the card flights the server asks for. */
export function useRoom() {
  const [room, setRoom] = useState<Room>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [flights, setFlights] = useState<FlyingCard[]>([]);
  const [clockOffset, setClockOffset] = useState(0);
  const viewerIdRef = useRef('');
  const turnOwnerRef = useRef<string | undefined>(undefined);
  const nextFlightId = useRef(0);

  const send = (command: object) => room?.send('command', command);
  const act = (action: Action | object) => send({ type: 'action', action });
  const leave = () => { void room?.leave(); setRoom(undefined); setSnapshot(undefined); };

  async function connect(connectionMode: ConnectionMode, name: string, roomCode: string) {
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
      history.replaceState(null, '', `?room=${joined.roomId}`);
      joined.onMessage('identity', (data: { token: string; roomId: string }) =>
        localStorage.setItem(STORAGE.token(data.roomId), data.token));
      joined.onMessage('snapshot', (data: Snapshot) => {
        viewerIdRef.current = data.viewerId;
        const turnOwner = data.game?.players[data.game.turn]?.id;
        if (turnOwner === data.viewerId && turnOwnerRef.current !== data.viewerId) playSound('turn');
        turnOwnerRef.current = turnOwner;
        setClockOffset(data.serverNow - Date.now());
        setSnapshot(data);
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
      return joined.roomId;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not join room');
      return undefined;
    }
  }
  return { room, snapshot, error, setError, flights, clockOffset, send, act, leave, connect };
}
export { center };
