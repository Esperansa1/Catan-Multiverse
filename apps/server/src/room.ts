import { randomInt, randomUUID } from 'node:crypto';
import { Client, Room } from '@colyseus/core';
import { Action, GameState, MAPS, RESOURCES, Resource, applyAction, createGame, playerView, sumHand } from '@hex/rules';
import { COLORS, SERVER } from './config.js';

interface Seat { id: string; token: string; name: string; color: string; connected: boolean; ready: boolean }
type Incoming = { type: string; [key: string]: unknown };

export class GameRoom extends Room {
  maxClients = SERVER.maxPlayers + SERVER.reconnectAllowance;
  private seats: Seat[] = [];
  private sessions = new Map<string, string>();
  private hostId = '';
  private game?: GameState;
  private mapId = MAPS[0]!.id;
  private seed = randomInt(1, SERVER.maxMapSeed);
  private replacementSeat?: string;
  private emptyTimer?: ReturnType<typeof setTimeout>;

  onCreate() {
    this.autoDispose = false;
    this.onMessage('command', (client, message: Incoming) => this.handle(client, message));
  }

  onJoin(client: Client, options: { name?: string; token?: string }) {
    if (this.emptyTimer) clearTimeout(this.emptyTimer);
    let seat = this.seats.find(s => s.token === options.token);
    if (seat) {
      if (seat.connected) {
        const previousSession = [...this.sessions].find(([, id]) => id === seat!.id)?.[0];
        if (previousSession) {
          this.sessions.delete(previousSession);
          this.clients.find(connected => connected.sessionId === previousSession)?.leave();
        }
      }
      seat.connected = true;
      const gamePlayer = this.game?.players.find(p => p.id === seat!.id);
      if (gamePlayer) gamePlayer.connected = true;
    } else if (this.game) {
      if (!this.replacementSeat) throw new Error('Game already started');
      seat = this.seats.find(s => s.id === this.replacementSeat);
      if (!seat || seat.connected) throw new Error('Replacement unavailable');
      seat.token = randomUUID(); seat.connected = true; seat.name = this.cleanName(options.name);
      const gamePlayer = this.game.players.find(p => p.id === seat!.id)!;
      gamePlayer.name = seat.name; gamePlayer.connected = true;
      this.replacementSeat = undefined;
    } else {
      if (this.seats.length >= SERVER.maxPlayers) throw new Error('Lobby is full');
      seat = { id: randomUUID(), token: randomUUID(), name: this.cleanName(options.name),
        color: COLORS[this.seats.length]!, connected: true, ready: false };
      this.seats.push(seat);
      if (!this.hostId) this.hostId = seat.id;
    }
    this.sessions.set(client.sessionId, seat.id);
    client.send('identity', { playerId: seat.id, token: seat.token, roomId: this.roomId });
    this.publish();
  }

  onLeave(client: Client) {
    const id = this.sessions.get(client.sessionId);
    if (!id) return;
    this.sessions.delete(client.sessionId);
    const seat = this.seats.find(s => s.id === id);
    if (seat) { seat.connected = false; seat.ready = false; }
    if (this.game) {
      const gamePlayer = this.game.players.find(p => p.id === id);
      if (gamePlayer) gamePlayer.connected = false;
    } else if (id === this.hostId) {
      this.hostId = this.seats.find(s => s.connected)?.id ?? this.hostId;
    }
    this.publish();
    if (!this.seats.some(s => s.connected)) this.emptyTimer = setTimeout(() => this.disconnect(), SERVER.emptyRoomLifetimeMs);
  }

  private cleanName(name?: string): string {
    return String(name || 'Player').trim().slice(0, SERVER.nameMaxLength) || 'Player';
  }

  private handle(client: Client, message: Incoming) {
    const id = this.sessions.get(client.sessionId);
    if (!id || !message || typeof message.type !== 'string') return;
    try {
      if (message.type === 'hello') {
        const seat = this.seats.find(s => s.id === id)!;
        client.send('identity', { playerId: seat.id, token: seat.token, roomId: this.roomId });
        this.publish();
      } else if (message.type === 'ready' && !this.game) {
        this.seats.find(s => s.id === id)!.ready = Boolean(message.value);
      } else if (message.type === 'configure' && !this.game && id === this.hostId) {
        if (typeof message.mapId !== 'string' || !MAPS.some(m => m.id === message.mapId)) throw new Error('Unknown map');
        this.mapId = message.mapId;
        if (Number.isSafeInteger(message.seed) && Number(message.seed) > 0) this.seed = Number(message.seed);
        this.seats.forEach(s => s.ready = false);
      } else if (message.type === 'removeSeat' && !this.game && id === this.hostId) {
        const index = this.seats.findIndex(s => s.id === message.playerId && !s.connected && s.id !== id);
        if (index < 0) throw new Error('Select an offline seat');
        this.seats.splice(index, 1);
      } else if (message.type === 'start' && !this.game && id === this.hostId) {
        if (this.seats.length < SERVER.minPlayers || this.seats.some(s => !s.connected || !s.ready)) throw new Error('All 3–4 players must be ready');
        this.game = createGame(this.seats.map(({ id, name, color }) => ({ id, name, color })), this.mapId, this.seed, [], 'base', randomInt(1, SERVER.maxMapSeed));
      } else if (message.type === 'replaceSeat' && this.game && id === this.hostId) {
        const seat = this.seats.find(s => s.id === message.playerId && !s.connected);
        if (!seat) throw new Error('Select a disconnected seat');
        this.replacementSeat = seat.id;
      } else if (message.type === 'action' && this.game) {
        if (this.game.players.some(p => !p.connected)) throw new Error('Game paused until players reconnect or are replaced');
        const action = structuredClone(message.action) as Action;
        if (!action || typeof action.type !== 'string') throw new Error('Invalid action');
        if (action.type === 'roll') action.dice = [randomInt(1, 7), randomInt(1, 7)];
        if (action.type === 'buyDevelopment') action.card = this.game.deck[0]!;
        if (action.type === 'moveRobber') {
          const target = this.game.players.find(p => p.id === action.victim);
          if (target && sumHand(target.hand)) {
            const cards = RESOURCES.flatMap(r => Array(target.hand[r]).fill(r)) as Resource[];
            action.stolen = cards[randomInt(cards.length)]!;
          } else action.stolen = undefined;
        }
        const next = applyAction(this.game, id, action);
        this.game = next;
      } else throw new Error('Command unavailable');
      this.publish();
    } catch (error) {
      client.send('error', { message: error instanceof Error ? error.message : 'Action failed' });
    }
  }

  private publish() {
    for (const client of this.clients) {
      const viewerId = this.sessions.get(client.sessionId);
      if (!viewerId) continue;
      client.send('snapshot', {
        roomId: this.roomId, viewerId, hostId: this.hostId,
        seats: this.seats.map(({ id, name, color, connected, ready }) => ({ id, name, color, connected, ready })),
        mapId: this.mapId, seed: this.seed, maps: MAPS, replacementSeat: this.replacementSeat,
        game: this.game ? playerView(this.game, viewerId) : undefined
      });
    }
  }
}
