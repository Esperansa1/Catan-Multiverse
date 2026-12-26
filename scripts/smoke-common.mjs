import { Client } from '@colyseus/sdk';

export const api = new Client(process.env.SERVER_URL ?? 'ws://127.0.0.1:2567');

/** The first snapshot a room sends from now on that fits. */
export function waitFor(room, predicate, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for room snapshot')), timeoutMs);
    room.onMessage('snapshot', data => {
      if (predicate(data)) { clearTimeout(timeout); resolve(data); }
    });
  });
}

export const leaveAll = rooms => Promise.all(rooms.map(room => room.leave().catch(() => {})));
