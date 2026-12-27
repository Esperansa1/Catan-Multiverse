// Plays a few moves on a running server, such as `docker compose up`. SERVER_URL chooses which.
import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';
import { createGame, applyAction, legalRoadEdges, legalSettlementVertices } from '@hex/rules';

const api = new Client(process.env.SERVER_URL ?? 'ws://127.0.0.1:2567');
/** The first snapshot a room sends from now on that fits. */
function waitFor(room, predicate, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for room snapshot')), timeoutMs);
    room.onMessage('snapshot', data => {
      if (predicate(data)) { clearTimeout(timeout); resolve(data); }
    });
  });
}

const rooms = [];
const resourceMotions = [];
async function hello(room) {
  room.onMessage('identity', () => {});
  room.onMessage('gameCue', () => {});
  room.onMessage('resourceMotion', motions => resourceMotions.push(...motions));
  room.onMessage('error', data => console.error('Room error:', data.message));
  const next = waitFor(room, data => Boolean(data.viewerId));
  room.send('command', { type: 'hello' });
  return next;
}
try {
  const first = await api.create('game', { name: 'Ada' }); rooms.push(first);
  const a = await hello(first);
  const second = await api.joinById(first.roomId, { name: 'Bea' }); rooms.push(second);
  const b = await hello(second);
  const third = await api.joinById(first.roomId, { name: 'Cam' }); rooms.push(third);
  const c = await hello(third);
  assert.equal(c.seats.length, 3);
  const separate = await api.create('game', { name: 'Dana' }); rooms.push(separate);
  const other = await hello(separate);
  assert.notEqual(other.roomId, first.roomId);
  assert.equal(other.seats.length, 1);

  for (const room of [first, second, third]) {
    const ready = waitFor(room, data => data.seats.filter(seat => seat.ready).length === [first, second, third].indexOf(room) + 1);
    room.send('command', { type: 'ready', value: true });
    await ready;
  }
  const started = waitFor(first, data => data.game?.phase === 'setupSettlement');
  first.send('command', { type: 'start' });
  const game = await started;
  assert.equal(game.game.players.length, 3);
  assert.equal(game.game.players[0].id, a.viewerId);
  assert.equal(game.game.players[1].id, b.viewerId);
  assert.equal(game.game.players[2].id, c.viewerId);
  assert.equal(game.game.players[1].hand, undefined);
  assert.equal(game.game.deck, undefined);
  assert.equal(game.game.board.robber in game.game.board.hexes, true);
  let expected = createGame(game.seats.map(seat => ({ id: seat.id, name: seat.name })), game.mapId, game.seed);
  const byId = new Map([[a.viewerId, first], [b.viewerId, second], [c.viewerId, third]]);
  while (expected.phase.startsWith('setup')) {
    const actorId = expected.players[expected.turn].id;
    const action = expected.phase === 'setupSettlement'
      ? { type: 'placeSettlement', vertex: legalSettlementVertices(expected, actorId)[0] }
      : { type: 'placeRoad', edge: legalRoadEdges(expected, actorId)[0] };
    expected = applyAction(expected, actorId, action);
    const next = waitFor(first, data => data.game?.setupStep === expected.setupStep && data.game?.phase === expected.phase);
    byId.get(actorId).send('command', { type: 'action', action });
    await next;
  }
  assert.ok(resourceMotions.some(motion => motion.sourceHex), 'setup resource cards should travel from producing hexes');
  const disconnected = waitFor(first, data => data.game?.players.some(p => p.id === c.viewerId && !p.connected));
  await third.leave();
  rooms.splice(rooms.indexOf(third), 1);
  await disconnected;
  const replacementReady = waitFor(first, data => data.replacementSeat === c.viewerId);
  first.send('command', { type: 'replaceSeat', playerId: c.viewerId });
  await replacementReady;
  const replacement = await api.joinById(first.roomId, { name: 'Dee' }); rooms.push(replacement);
  const dee = await hello(replacement);
  assert.equal(dee.viewerId, c.viewerId);
  assert.equal(dee.game.players.find(p => p.id === c.viewerId).name, 'Dee');
  const rolled = waitFor(first, data => data.game?.phase !== 'roll');
  first.send('command', { type: 'action', action: { type: 'roll' } });
  await rolled;
  console.log('Multiplayer smoke passed: room isolation, setup, hidden state, replacement, and server roll.');
} finally {
  await Promise.all(rooms.map(room => room.leave().catch(() => {})));
}
