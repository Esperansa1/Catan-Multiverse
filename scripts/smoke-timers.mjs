import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';

// A running server with a short turn timer must place pieces for a player who does not act.
const api = new Client(process.env.SERVER_URL ?? 'ws://127.0.0.1:2567');
const rooms = [];
const TIMER = { turnMs: 1200, decisionMs: 1200 };
function waitFor(room, predicate) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for snapshot')), 8000);
    room.onMessage('snapshot', data => { if (predicate(data)) { clearTimeout(timeout); resolve(data); } });
  });
}
try {
  const host = await api.create('game', { name: 'Ada' }); rooms.push(host);
  host.onMessage('identity', () => {}); host.onMessage('error', d => console.error('Room error:', d.message));
  for (const name of ['Bea', 'Cam']) {
    const room = await api.joinById(host.roomId, { name }); rooms.push(room);
    room.onMessage('identity', () => {}); room.onMessage('snapshot', () => {});
    room.send('command', { type: 'hello' });
  }
  host.send('command', { type: 'hello' });
  host.send('command', { type: 'configure', mapId: 'beginner', seed: 7, timers: TIMER });
  await new Promise(r => setTimeout(r, 500)); // configure clears ready, so let it land first
  for (const room of rooms) room.send('command', { type: 'ready', value: true });
  await waitFor(host, d => d.seats.length === 3 && d.seats.every(s => s.ready));
  const started = waitFor(host, d => d.game?.phase === 'setupSettlement');
  host.send('command', { type: 'start' });
  const first = await started;
  assert.equal(first.game.timers.turnMs, TIMER.turnMs);
  assert.ok(first.game.deadline > first.serverNow, 'the step carries a deadline in the future');
  const second = await waitFor(host, d => d.game?.setupStep === 1);
  assert.equal(second.game.players[0].settlements.length, 1, 'expired setup turn placed a settlement');
  assert.equal(second.game.players[0].roads.length, 1, 'expired setup turn placed a road');
  assert.ok(second.game.log.length > 1, 'the log lists what happened');
  console.log('Timer smoke passed: an idle player is placed automatically.');
} finally {
  await Promise.all(rooms.map(room => room.leave().catch(() => {})));
}
