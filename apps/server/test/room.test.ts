import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '@colyseus/core';
import { TURN_TIMER_SECONDS, legalActions, pick, playerView, seededRandom, type GameState, type LobbySettings, type PlayerSkins } from '@hex/rules';
import { completeSnapshot, type SentSnapshot } from '../../client/src/snapshot.js';
import { SERVER } from '../src/config.js';
import { GameRoom } from '../src/room.js';

/** What a browser gets from the room; the fields these tests read. */
interface Snapshot { hostId: string; viewerId: string; replacementSeat?: string; seats: { id: string; name: string; connected: boolean; ready: boolean; skins: PlayerSkins }[]; settings: LobbySettings; game?: GameState }
type Join = Parameters<GameRoom['onJoin']>[1];

/** A room with fake connections: no network, the same room code. */
function openRoom() {
  const room = new GameRoom(); let joined = 0;
  const clients: Client[] = []; Object.assign(room, { clients, roomId: 'room' });
  const disconnect = vi.spyOn(room, 'disconnect').mockResolvedValue(undefined as never);
  room.onCreate({});
  const handle = (room as unknown as { handle(client: Client, message: object): void }).handle.bind(room);
  function join(options: Join) {
    const got = new Map<string, unknown>(), errors: string[] = [];
    const client = { sessionId: `s${++joined}`, send: (type: string, data: { message: string }) => { if (type === 'error') errors.push(data.message); else got.set(type, data); }, leave: () => {} } as unknown as Client;
    clients.push(client);
    try { room.onJoin(client, options); } catch (error) { clients.splice(clients.indexOf(client), 1); throw error; }
    return {
      errors, name: options.name,
      get token() { return (got.get('identity') as { token: string }).token; },
      get view() { return got.get('snapshot') as Snapshot; },
      /** Called with every snapshot, as it was sent. */
      onSnapshot: (listen: (sent: SentSnapshot) => void) => { const { send } = client; client.send = ((type: string, data: SentSnapshot) => { send.call(client, type, data as never); if (type === 'snapshot') listen(data); }) as typeof client.send; },
      send: (message: object) => handle(client, message),
      leave: () => { clients.splice(clients.indexOf(client), 1); room.onLeave(client); }
    };
  }
  type Seat = ReturnType<typeof join>;
  const start = (seats: Seat[], timer = 0) => {
    for (let i = 0; i < timer; i++) seats[0]!.send({ type: 'configure', timerStep: 1 });
    for (const seat of seats) seat.send({ type: 'ready', value: true });
    seats[0]!.send({ type: 'start' }); expect(seats[0]!.view.game).toBeDefined();
  };
  return { room, disconnect, join, start };
}
const table = () => { const open = openRoom(); const seats = ['Ada', 'Bea', 'Cam'].map(name => open.join({ name })); return { ...open, seats, ada: seats[0]!, bea: seats[1]!, cam: seats[2]! }; };
const idOf = (seat: { view: Snapshot }) => seat.view.viewerId;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('looks', () => {
  it('everyone dresses their own pieces and nobody else\'s, stays ready, and wears them in the game', () => {
    const { join, start, seats, ada, bea, cam } = table(), city = (seat = ada) => seat.view.seats.map(one => one.skins.city);
    const watcher = join({ spectate: true });
    for (const seat of seats) seat.send({ type: 'ready', value: true });
    bea.send({ type: 'dress', skins: { city: 'tall' } }); cam.send({ type: 'dress', skins: { city: 'castle' } }); cam.send({ type: 'dress', skins: { road: 'rails' }, playerId: idOf(ada) });
    for (const seat of [...seats, watcher]) expect(city(seat)).toEqual(['classic', 'tall', 'castle']);
    expect(ada.view.seats.map(seat => seat.skins.road)).toEqual(['classic', 'classic', 'rails']); expect(ada.view.seats.every(seat => seat.ready)).toBe(true);
    bea.send({ type: 'dress', skins: { city: 'nonsense' } }); expect(bea.errors).toEqual(['Invalid skin']);
    bea.send({ type: 'dress', skins: { robber: 'ninja' } }); bea.send({ type: 'configure', settings: { skins: { robber: 'ninja' } } }); expect(bea.errors).toHaveLength(3); expect(ada.view.settings.skins.robber).toBe('classic');
    watcher.send({ type: 'dress', skins: { city: 'tall' } }); expect(watcher.errors).toEqual(['Spectators cannot play']);
    start(seats); for (const seat of [...seats, watcher]) expect(seat.view.game!.players.map(player => player.skins.city)).toEqual(['classic', 'tall', 'castle']);
    ada.send({ type: 'dress', skins: { city: 'tall' } }); expect(ada.errors).toEqual(['Command unavailable']); expect(city()).toEqual(['classic', 'tall', 'castle']);
  });
});

describe('replacing a player', () => {
  it('needs the host, and gives the seat and a new token to the newcomer only', () => {
    const { join, start, seats, ada, bea, cam } = table(); start(seats); const seat = idOf(cam), token = cam.token; cam.leave();
    expect(() => join({ name: 'Dee' })).toThrow('Game already started');
    bea.send({ type: 'replaceSeat', playerId: seat }); expect(bea.errors).toEqual(['Command unavailable']);
    ada.send({ type: 'replaceSeat', playerId: idOf(bea) }); expect(ada.errors).toEqual(['Select a disconnected seat']);
    ada.send({ type: 'replaceSeat', playerId: seat }); const dee = join({ name: 'Dee' });
    expect(idOf(dee)).toBe(seat); expect(dee.token).not.toBe(token); expect(ada.view.game!.players[2]!.name).toBe('Dee');
    expect(() => join({ name: 'Cam', token })).toThrow('Game already started');
    expect(() => join({ name: 'Eve' })).toThrow('Game already started');
    for (const other of [ada, bea]) expect(JSON.stringify(other.view)).not.toContain(dee.token);
  });
  it('closes an opened seat again when its owner returns', () => {
    const { join, start, seats, ada, cam } = table(); start(seats); const token = cam.token; cam.leave();
    ada.send({ type: 'replaceSeat', playerId: idOf(cam) }); const back = join({ token }); expect(ada.view.replacementSeat).toBeUndefined();
    back.leave(); expect(() => join({ name: 'Eve' })).toThrow('Game already started');
    expect(idOf(join({ token }))).toBe(idOf(cam));
  });
  it('pauses the game while a seat is empty', () => {
    const { start, seats, ada, cam } = table(); start(seats); const vertex = ada.view.game!.board.vertices, place = { type: 'action', action: { type: 'placeSettlement', vertex: Object.keys(vertex)[0] } };
    cam.leave(); ada.send(place); expect(ada.errors).toEqual(['Game paused until players reconnect or are replaced']);
  });
});

describe('the host', () => {
  it('is the next connected player when the host leaves a game, and can then open the seat', () => {
    const { join, start, seats, ada, bea } = table(); start(seats); const seat = idOf(ada); ada.leave();
    expect(bea.view.hostId).toBe(idOf(bea));
    bea.send({ type: 'replaceSeat', playerId: seat }); expect(idOf(join({ name: 'Dee' }))).toBe(seat);
    expect(bea.view.hostId).toBe(idOf(bea));
  });
  it('is the first to enter a lobby everybody left', () => {
    const { join } = openRoom(); const ada = join({ name: 'Ada' }), seat = idOf(ada); ada.leave();
    const bea = join({ name: 'Bea' }); expect(bea.view.hostId).toBe(idOf(bea));
    bea.send({ type: 'removeSeat', playerId: seat }); expect(bea.view.seats.map(s => s.name)).toEqual(['Bea']);
  });
  it('stays the host when an old connection closes after they are back on a new one', () => {
    const { join, start, seats, ada, bea } = table(); start(seats); const back = join({ token: ada.token }); ada.leave();
    expect(bea.view.hostId).toBe(idOf(back)); expect(bea.view.seats[0]!.connected).toBe(true);
  });
  it('stays the host while connected, also when others come and go', () => {
    const { join, seats, ada, bea } = table(); const token = bea.token; bea.leave(); join({ token }); expect(seats[0]!.view.hostId).toBe(idOf(ada));
  });
});

describe('an empty room', () => {
  it('closes when nobody ever takes a seat, also when someone only watched', () => {
    const { disconnect, join } = openRoom(); join({ spectate: true }).leave();
    vi.advanceTimersByTime(SERVER.emptyRoomLifetimeMs - 1); expect(disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(disconnect).toHaveBeenCalledOnce();
  });
  it('closes after its lifetime, also when a visitor was refused meanwhile', () => {
    const { disconnect, join, start, seats } = table(); start(seats); for (const seat of seats) seat.leave();
    vi.advanceTimersByTime(SERVER.emptyRoomLifetimeMs / 2); expect(() => join({ name: 'Eve' })).toThrow('Game already started');
    expect(disconnect).not.toHaveBeenCalled(); vi.advanceTimersByTime(SERVER.emptyRoomLifetimeMs / 2); expect(disconnect).toHaveBeenCalledOnce();
  });
  it('stays open when a player returns', () => {
    const { disconnect, join, seats } = table(); const token = seats[0]!.token; for (const seat of seats) seat.leave();
    join({ token }); vi.advanceTimersByTime(2 * SERVER.emptyRoomLifetimeMs); expect(disconnect).not.toHaveBeenCalled();
  });
});

describe('the turn timer', () => {
  it('plays for a table where nobody does anything, and counts its rolls', () => {
    const { start, seats, ada } = table(); start(seats, 1); const turnMs = TURN_TIMER_SECONDS[1]! * 1000;
    vi.advanceTimersByTime(turnMs * 60); const game = ada.view.game!; const rolls = game.log.filter(entry => / rolled \d+\.$/.test(entry.text)).length;
    expect(rolls).toBeGreaterThan(40); expect(Object.values(game.diceCounts).reduce((a, b) => a + b, 0)).toBe(rolls);
  });
  it('waits while a player is away and starts afresh when they are back', () => {
    const { join, start, seats, ada, cam } = table(); start(seats, 1); const turnMs = TURN_TIMER_SECONDS[1]! * 1000; const token = cam.token;
    vi.advanceTimersByTime(turnMs - 1); cam.leave(); vi.advanceTimersByTime(turnMs * 5); expect(ada.view.game!.setupStep).toBe(0);
    join({ token }); vi.advanceTimersByTime(turnMs - 1); expect(ada.view.game!.setupStep).toBe(0); vi.advanceTimersByTime(1); expect(ada.view.game!.setupStep).toBe(1);
  });
});

it('lets a spectator watch without a seat, a hand or a say', () => {
  const { join, start, seats, ada } = table(); start(seats); const watcher = join({ spectate: true });
  expect(watcher.view.game!.players.every(player => player.hand === undefined)).toBe(true); expect(watcher.view.seats).toHaveLength(3);
  for (const message of [{ type: 'chat', text: 'hi' }, { type: 'replaceSeat', playerId: idOf(ada) }, { type: 'action', action: { type: 'roll' } }]) watcher.send(message);
  expect(watcher.errors).toEqual(Array(3).fill('Spectators cannot play'));
});
it('refuses an action from a player whose turn it is not, and changes nothing', () => {
  const { room, start, seats, ada, bea } = table(); start(seats); const game = (room as unknown as { game: GameState }).game;
  const action = legalActions(game, idOf(ada))[0]!; bea.send({ type: 'action', action });
  expect(bea.errors).toEqual(['Illegal settlement location']); expect(ada.view.game!.setupStep).toBe(0); expect(ada.view.game!.players.every(p => !p.settlements.length)).toBe(true);
  ada.send({ type: 'action', action }); expect(ada.errors).toEqual([]); expect(bea.view.game!.players[0]!.settlements).toHaveLength(1);
});

describe('a browser that asks for changes only', () => {
  it.each([[undefined, undefined], ['explorersPirates', 'landHo']])('ends up with the same game as one that is sent everything (%s)', (expansion, scenario) => {
    const { room, start, seats, ada, bea } = table(), random = seededRandom(7); if (expansion) ada.send({ type: 'configure', expansion, scenario });
    let kept: ReturnType<typeof completeSnapshot> | undefined, whole = 0, sent = 0, revealed = 0;
    bea.onSnapshot(data => { sent++; if (data.game?.board.edges) whole++; if (kept?.game && data.game?.board.hexes) revealed++; kept = completeSnapshot(data, kept); });
    bea.send({ type: 'hello', changesOnly: true }); start(seats);
    const live = () => (room as unknown as { game: GameState }).game;
    for (let i = 0; i < 250 && live().phase !== 'finished'; i++) {
      // The test's own move, sent by whoever may make it: a real one goes through the room.
      const moves = live().players.flatMap(p => legalActions(live(), p.id).map(action => ({ id: p.id, action })));
      const { id, action } = pick(moves, random); seats.find(seat => idOf(seat) === id)!.send({ type: 'action', action });
      expect(JSON.stringify(kept!.game)).toBe(JSON.stringify(playerView(live(), idOf(bea)))); // toEqual took most of this test
    }
    expect(kept!.maps.length).toBeGreaterThan(0); expect(whole, 'the edges are sent once').toBe(1); expect(sent).toBeGreaterThan(250);
    // Random play need not explore, so turn a hex over the way a rule does: the hexes are sent again, and nothing else of the board.
    const before = revealed, { board } = live(), hex = Object.values(board.hexes)[0]!;
    (room as unknown as { game: GameState }).game = { ...live(), board: { ...board, hexes: { ...board.hexes, [hex.id]: { ...hex, terrain: 'gold' } } } };
    (room as unknown as { publish(): void }).publish();
    expect(revealed).toBe(before + 1); expect(whole).toBe(1); expect(kept!.game!.board.hexes[hex.id]!.terrain).toBe('gold');
    // The host's rematch deals a new board: everything again.
    const edges = kept!.game!.board.edges;
    (room as unknown as { startGame(): void; publish(): void }).startGame(); (room as unknown as { publish(): void }).publish();
    expect(kept!.game!.board.edges).not.toBe(edges); expect(JSON.stringify(kept!.game)).toBe(JSON.stringify(playerView(live(), idOf(bea)))); // toEqual took most of this test
  });
});
