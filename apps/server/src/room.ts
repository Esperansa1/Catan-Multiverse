import { randomInt, randomUUID } from 'node:crypto';
import { Client, Room } from '@colyseus/core';
import { Action, GAME_RULES, GameState, MAPS, RESOURCES, Resource, applyAction, createGame, playerView, sumHand } from '@hex/rules';
import { COLORS, SERVER } from './config.js';
import { createSandboxGame, prepareSandboxRobber, prepareSandboxRoll, refillSandbox } from './sandbox.js';

interface Seat { id: string; token: string; name: string; color: string; connected: boolean; ready: boolean }
type Incoming = { type: string; [key: string]: unknown };
interface ResourceMotion {
  toPlayer: string;
  resource?: Resource;
  count: number;
  sourceHex?: string;
  sourcePlayer?: string;
}

function resourceMotions(before: GameState, after: GameState, action: Action, actorId: string,
  autoAcceptedTradePartner?: string): ResourceMotion[] {
  const remaining = new Map(after.players.map(player => {
    const previous = before.players.find(candidate => candidate.id === player.id)!;
    return [player.id, Object.fromEntries(RESOURCES.map(resource =>
      [resource, Math.max(0, player.hand[resource] - previous.hand[resource])])) as Record<Resource, number>] as const;
  }));
  const motions: ResourceMotion[] = [];
  const add = (toPlayer: string, resource: Resource, requested: number, sourceHex?: string) => {
    const budget = remaining.get(toPlayer);
    if (!budget) return;
    const count = Math.min(requested, budget[resource]);
    if (count <= 0) return;
    budget[resource] -= count;
    motions.push({ toPlayer, resource, count, sourceHex });
  };
  if (action.type === 'roll' || action.type === 'placeSettlement') {
    const hexes = action.type === 'roll'
      ? Object.values(after.board.hexes).filter(hex =>
        hex.number === action.dice[0] + action.dice[1] && hex.id !== after.board.robber)
      : after.board.vertices[action.vertex]?.hexes.map(id => after.board.hexes[id]!) ?? [];
    for (const hex of hexes) {
      if (!RESOURCES.includes(hex.terrain as Resource)) continue;
      const resource = hex.terrain as Resource;
      for (const vertex of action.type === 'placeSettlement' ? [action.vertex] : hex.vertices) {
        const player = after.players.find(candidate =>
          candidate.settlements.includes(vertex) || candidate.cities.includes(vertex));
        if (!player) continue;
        add(player.id, resource, player.cities.includes(vertex) ? 2 : 1, hex.id);
      }
    }
  }
  if (action.type === 'moveRobber' && action.victim) {
    const resource = RESOURCES.find(candidate => remaining.get(actorId)?.[candidate]);
    if (resource) {
      remaining.get(actorId)![resource]--;
      motions.push({ toPlayer: actorId, sourcePlayer: action.victim, count: 1 });
    }
  }
  const acceptedOffer = action.type === 'acceptTrade'
    ? { from: actorId, partnerId: action.partnerId }
    : autoAcceptedTradePartner ? { from: actorId, partnerId: autoAcceptedTradePartner } : undefined;
  for (const [playerId, budget] of remaining) for (const resource of RESOURCES) {
    if (budget[resource] > 0) motions.push({ toPlayer: playerId,
      resource: acceptedOffer ? undefined : resource,
      count: budget[resource],
      sourcePlayer: acceptedOffer
        ? playerId === acceptedOffer.from ? acceptedOffer.partnerId : acceptedOffer.from
        : undefined });
  }
  return motions;
}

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
  private sandbox = false;

  onCreate(options: { sandbox?: boolean }) {
    this.sandbox = options?.sandbox === true;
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
      if (this.sandbox) this.game = createSandboxGame(seat, this.mapId, this.seed);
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
      } else if (message.type === 'sandbox' && this.sandbox && this.game && id === this.hostId) {
        if (message.command === 'refill') this.game = refillSandbox(this.game, id);
        else if (message.command === 'roll') this.game = prepareSandboxRoll(this.game, id);
        else if (message.command === 'robber') this.game = prepareSandboxRobber(this.game, id);
        else if (message.command === 'reset' || message.command === 'map') {
          if (message.command === 'map') {
            if (typeof message.mapId !== 'string' || !MAPS.some(map => map.id === message.mapId && map.supportedPlayers.includes(GAME_RULES.minPlayers) && !map.expansions.length)) throw new Error('Sandbox map unavailable');
            this.mapId = message.mapId;
          }
          if (message.newSeed === true) this.seed = randomInt(1, SERVER.maxMapSeed);
          this.game = createSandboxGame(this.seats[0]!, this.mapId, this.seed);
        } else throw new Error('Unknown sandbox command');
      } else if (message.type === 'replaceSeat' && this.game && id === this.hostId) {
        const seat = this.seats.find(s => s.id === message.playerId && !s.connected);
        if (!seat) throw new Error('Select a disconnected seat');
        this.replacementSeat = seat.id;
      } else if (message.type === 'action' && this.game) {
        if (this.game.players.some(p => !p.connected)) throw new Error('Game paused until players reconnect or are replaced');
        const action = structuredClone(message.action) as Action;
        if (!action || typeof action.type !== 'string') throw new Error('Invalid action');
        if (action.type === 'roll') {
          do {
            action.dice = [randomInt(1, GAME_RULES.diceSides + 1), randomInt(1, GAME_RULES.diceSides + 1)];
          } while (this.sandbox && action.dice[0] + action.dice[1] === GAME_RULES.robberRoll);
        }
        if (action.type === 'buyDevelopment') action.card = this.game.deck[0]!;
        if (action.type === 'moveRobber') {
          const target = this.game.players.find(p => p.id === action.victim);
          if (target && sumHand(target.hand)) {
            const cards = RESOURCES.flatMap(r => Array(target.hand[r]).fill(r)) as Resource[];
            action.stolen = cards[randomInt(cards.length)]!;
          } else action.stolen = undefined;
        }
        const previous = this.game;
        let next = applyAction(previous, id, action);
        let autoAcceptedTradePartner: string | undefined;
        if (this.sandbox && action.type === 'endTurn') next = prepareSandboxRoll(next, id);
        if (this.sandbox && action.type === 'offerTrade') {
          const offer = next.offers.at(-1);
          if (offer) {
            for (const demo of next.players.filter(player => player.id !== id)) {
              try {
                const resource = offer.receiveAny
                  ? RESOURCES.find(candidate => demo.hand[candidate] > 0)
                  : undefined;
                next = applyAction(next, demo.id, { type: 'respondTrade', offerId: offer.id, accept: true, resource });
                next = applyAction(next, id, { type: 'acceptTrade', offerId: offer.id, partnerId: demo.id });
                autoAcceptedTradePartner = demo.id;
                break;
              }
              catch { /* Try another demo player when this one cannot afford the offer. */ }
            }
          }
        }
        const motions = resourceMotions(previous, next, action, id, autoAcceptedTradePartner);
        this.game = next;
        this.publish();
        for (const peer of this.clients) peer.send('gameCue', {
          action: action.type, actorId: id, victimId: action.type === 'moveRobber' ? action.victim : undefined
        });
        if (motions.length) for (const peer of this.clients) peer.send('resourceMotion', motions);
        return;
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
        roomId: this.roomId, viewerId, hostId: this.hostId, sandbox: this.sandbox,
        seats: this.seats.map(({ id, name, color, connected, ready }) => ({ id, name, color, connected, ready })),
        mapId: this.mapId, seed: this.seed, maps: MAPS, replacementSeat: this.replacementSeat,
        game: this.game ? playerView(this.game, viewerId) : undefined
      });
    }
  }
}
