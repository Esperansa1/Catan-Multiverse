import { randomInt, randomUUID } from 'node:crypto';
import { Client, Room } from '@colyseus/core';
import {
  Action, EXPANSIONS, Expansion, GAME_RULES, GameState, MAPS, Random, TIMER_PRESETS, TimerSettings, amount, applyAction, createGame,
  isPlayableExpansion, nextDeadline, parseAction, parseTimers, playerView, resolveExpiry, stampDeadlines
} from '@hex/rules';
import { COLORS, SERVER } from './config.js';
import { createSandboxGame, prepareSandboxRobber, prepareSandboxRoll, refillSandbox, rerollWithoutRobber } from './sandbox.js';

interface Seat { id: string; token: string; name: string; color: string; connected: boolean; ready: boolean }
type Incoming = { type: string; [key: string]: unknown };
/** The only source of dice, steals and shuffles in a live game. */
const serverRandom: Random = { int: max => randomInt(max) };
interface ResourceMotion {
  toPlayer: string;
  resource?: string;
  count: number;
  sourceHex?: string;
  sourcePlayer?: string;
}

function resourceMotions(before: GameState, after: GameState, action: Action, actorId: string,
  autoAcceptedTradePartner?: string): ResourceMotion[] {
  const cardIds = Object.keys(after.bank);
  const remaining = new Map(after.players.map(player => {
    const previous = before.players.find(candidate => candidate.id === player.id)!;
    return [player.id, Object.fromEntries(cardIds.map(card =>
      [card, Math.max(0, amount(player.hand, card) - amount(previous.hand, card))])) as Record<string, number>] as const;
  }));
  const motions: ResourceMotion[] = [];
  const add = (toPlayer: string, resource: string, requested: number, sourceHex?: string) => {
    const budget = remaining.get(toPlayer);
    if (!budget) return;
    const count = Math.min(requested, budget[resource] ?? 0);
    if (count <= 0) return;
    budget[resource] = (budget[resource] ?? 0) - count;
    motions.push({ toPlayer, resource, count, sourceHex });
  };
  if (action.type === 'roll' || action.type === 'placeSettlement') {
    const hexes = action.type === 'roll'
      ? Object.values(after.board.hexes).filter(hex =>
        hex.number === (after.dice ?? []).slice(0, 2).reduce((a, b) => a + b, 0) && hex.id !== after.board.robber)
      : after.board.vertices[action.vertex]?.hexes.map(id => after.board.hexes[id]!) ?? [];
    for (const hex of hexes) {
      if (!cardIds.includes(hex.terrain)) continue;
      const resource = hex.terrain;
      for (const vertex of action.type === 'placeSettlement' ? [action.vertex] : hex.vertices) {
        const player = after.players.find(candidate =>
          candidate.settlements.includes(vertex) || candidate.cities.includes(vertex));
        if (!player) continue;
        add(player.id, resource, player.cities.includes(vertex) ? 2 : 1, hex.id);
      }
    }
  }
  const acceptedOffer = action.type === 'acceptTrade'
    ? { from: actorId, partnerId: action.partnerId }
    : autoAcceptedTradePartner ? { from: actorId, partnerId: autoAcceptedTradePartner } : undefined;
  if (action.type === 'moveRobber' && action.victim) {
    const resource = cardIds.find(candidate => remaining.get(actorId)?.[candidate]);
    if (resource) {
      remaining.get(actorId)![resource]!--;
      motions.push({ toPlayer: actorId, sourcePlayer: action.victim, count: 1 });
    }
  }
  // Cards taken from other players (monopolies, steals) fly from each victim. Only a card the action
  // names publicly (the monopoly resource) is shown; any other taken card stays face down.
  const named = action.type === 'playDevelopment' ? action.resource
    : action.type === 'extension' ? (action.payload as { resource?: unknown } | undefined)?.resource : undefined;
  if (!acceptedOffer) for (const [playerId, budget] of remaining) for (const resource of cardIds) {
    for (const victim of after.players) {
      if (victim.id === playerId || !budget[resource]) continue;
      const lost = amount(before.players.find(candidate => candidate.id === victim.id)!.hand, resource) - amount(victim.hand, resource);
      const count = Math.min(lost, budget[resource]!);
      if (count <= 0) continue;
      budget[resource]! -= count;
      motions.push({ toPlayer: playerId, resource: resource === named ? resource : undefined, count, sourcePlayer: victim.id });
    }
  }
  for (const [playerId, budget] of remaining) for (const resource of cardIds) {
    if ((budget[resource] ?? 0) > 0) motions.push({ toPlayer: playerId,
      resource,
      count: budget[resource] ?? 0,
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
  private expansion?: Expansion;
  private scenario = 'base';
  private timers: TimerSettings = TIMER_PRESETS.off;
  private timeout?: ReturnType<typeof setTimeout>;
  private chat: { id: number; from: string; text: string }[] = [];
  private chatCount = 0;
  private diceCounts: Record<number, number> = {};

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
      if (this.seats.length >= this.seatLimit()) throw new Error('Lobby is full');
      seat = { id: randomUUID(), token: randomUUID(), name: this.cleanName(options.name),
        color: COLORS[this.seats.length]!, connected: true, ready: false };
      this.seats.push(seat);
      if (!this.hostId) this.hostId = seat.id;
      if (this.sandbox) this.game = createSandboxGame(seat, this.mapId, this.seed);
    }
    this.sessions.set(client.sessionId, seat.id);
    client.send('identity', { playerId: seat.id, token: seat.token, roomId: this.roomId });
    this.resumeTimers();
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
    this.resumeTimers();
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
      } else if (message.type === 'chat') {
        const text = String(message.text ?? '').trim().slice(0, SERVER.chatMaxLength);
        if (!text) throw new Error('Message is empty');
        this.chat.push({ id: ++this.chatCount, from: id, text });
        this.chat = this.chat.slice(-SERVER.chatHistory);
      } else if (message.type === 'ready' && !this.game) {
        this.seats.find(s => s.id === id)!.ready = Boolean(message.value);
      } else if (message.type === 'configure' && !this.game && id === this.hostId) {
        const chosen = MAPS.find(m => m.id === message.mapId);
        if (!chosen) throw new Error('Unknown map');
        if (this.seats.length > Math.max(...chosen.supportedPlayers)) throw new Error('Too many players for this map');
        this.mapId = chosen.id;
        if (Number.isSafeInteger(message.seed) && Number(message.seed) > 0) this.seed = Number(message.seed);
        if ('expansion' in message) this.chooseExpansion(message.expansion, message.scenario);
        if ('timers' in message) this.timers = parseTimers(message.timers);
        this.seats.forEach(s => s.ready = false);
      } else if (message.type === 'removeSeat' && !this.game && id === this.hostId) {
        const index = this.seats.findIndex(s => s.id === message.playerId && !s.connected && s.id !== id);
        if (index < 0) throw new Error('Select an offline seat');
        this.seats.splice(index, 1);
      } else if (message.type === 'start' && !this.game && id === this.hostId) {
        if (this.seats.length < SERVER.minPlayers || this.seats.some(s => !s.connected || !s.ready)) throw new Error('All 3–4 players must be ready');
        this.game = createGame(this.seats.map(({ id, name, color }) => ({ id, name, color })), this.mapId, this.seed,
          this.expansion ? [this.expansion] : [], this.scenario, randomInt(1, SERVER.maxMapSeed), this.timers);
        this.game = stampDeadlines(this.game, undefined, Date.now());
        this.diceCounts = {};
        this.schedule();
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
        const action = parseAction(message.action, this.game);
        const previous = this.game;
        let next = this.sandbox && action.type === 'roll'
          ? rerollWithoutRobber(previous, id, action, serverRandom)
          : applyAction(previous, id, action, serverRandom);
        let autoAcceptedTradePartner: string | undefined;
        if (this.sandbox && action.type === 'endTurn') next = prepareSandboxRoll(next, id);
        if (this.sandbox && action.type === 'offerTrade') {
          const offer = next.offers.at(-1);
          if (offer) {
            for (const demo of next.players.filter(player => player.id !== id)) {
              try {
                const resource = offer.receiveAny
                  ? Object.keys(demo.hand).find(candidate => amount(demo.hand, candidate) > 0)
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
        if (action.type === 'roll' && next.dice) {
          const total = next.dice.slice(0, GAME_RULES.baseDiceCount).reduce((a, b) => a + b, 0);
          this.diceCounts[total] = (this.diceCounts[total] ?? 0) + 1;
        }
        const motions = resourceMotions(previous, next, action, id, autoAcceptedTradePartner);
        this.game = stampDeadlines(next, previous, Date.now());
        this.schedule();
        this.publish();
        for (const peer of this.clients) peer.send('gameCue', {
          action: action.type, actorId: id, victimId: action.type === 'moveRobber' ? action.victim : undefined
        });
        // Trade terms can include a private counter-offer: only the two parties see which cards moved.
        const parties = action.type === 'acceptTrade' ? [id, action.partnerId]
          : autoAcceptedTradePartner ? [id, autoAcceptedTradePartner] : undefined;
        if (motions.length) for (const peer of this.clients) peer.send('resourceMotion',
          parties && !parties.includes(this.sessions.get(peer.sessionId) ?? '')
            ? motions.map(motion => ({ ...motion, resource: undefined })) : motions);
        return;
      } else throw new Error('Command unavailable');
      this.publish();
    } catch (error) {
      client.send('error', { message: error instanceof Error ? error.message : 'Action failed' });
    }
  }

  /** Room size follows the chosen map: the most players it supports, never more than the rules allow. */
  private seatLimit(): number {
    return Math.min(SERVER.maxPlayers, Math.max(...MAPS.find(m => m.id === this.mapId)!.supportedPlayers));
  }

  private chooseExpansion(expansion: unknown, scenario: unknown) {
    if (expansion === null || expansion === undefined || expansion === '') {
      this.expansion = undefined; this.scenario = 'base';
      if (MAPS.find(m => m.id === this.mapId)?.expansions.length) this.mapId = MAPS[0]!.id;
      return;
    }
    const entry = EXPANSIONS.find(candidate => candidate.id === expansion);
    if (!entry || !isPlayableExpansion(entry.id)) throw new Error('Expansion unavailable');
    if (typeof scenario !== 'string' || !entry.scenarios.includes(scenario)) throw new Error('Scenario unavailable');
    // An expansion scenario plays on its own map.
    if (this.seats.length > (entry.maxPlayers ?? SERVER.maxPlayers)) throw new Error('Too many players for this expansion');
    const map = MAPS.find(m => m.expansions.includes(entry.id) && m.scenario === scenario);
    const current = MAPS.find(m => m.id === this.mapId)!;
    if (!map && (current.expansions.length || Math.max(...current.supportedPlayers) > (entry.maxPlayers ?? SERVER.maxPlayers)))
      this.mapId = MAPS.find(m => !m.expansions.length && Math.max(...m.supportedPlayers) <= (entry.maxPlayers ?? SERVER.maxPlayers))!.id;
    if (map) {
      if (this.seats.length > Math.max(...map.supportedPlayers)) throw new Error('Too many players for this scenario');
      this.mapId = map.id;
    }
    this.expansion = entry.id; this.scenario = scenario;
  }

  /** Run the next turn or decision timer. Timers pause while a seat is empty and restart on return. */
  private schedule() {
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = undefined;
    const game = this.game;
    if (!game || this.sandbox || game.players.some(p => !p.connected)) return;
    const due = nextDeadline(game);
    if (due === undefined) return;
    this.timeout = setTimeout(() => {
      if (!this.game) return;
      const previous = this.game;
      this.game = stampDeadlines(resolveExpiry(previous, Date.now(), serverRandom), previous, Date.now());
      this.schedule();
      this.publish();
    }, Math.max(0, due - Date.now()));
  }

  /** Give every step a fresh clock after the table was paused. */
  private resumeTimers() {
    if (!this.game || this.game.players.some(p => !p.connected)) { this.schedule(); return; }
    const cleared = structuredClone(this.game);
    cleared.deadline = undefined;
    for (const d of cleared.pending) d.deadline = undefined;
    this.game = stampDeadlines(cleared, undefined, Date.now());
    this.schedule();
  }

  private publish() {
    for (const client of this.clients) {
      const viewerId = this.sessions.get(client.sessionId);
      if (!viewerId) continue;
      client.send('snapshot', {
        roomId: this.roomId, viewerId, hostId: this.hostId, sandbox: this.sandbox,
        seats: this.seats.map(({ id, name, color, connected, ready }) => ({ id, name, color, connected, ready })),
        mapId: this.mapId, seed: this.seed, maps: MAPS, replacementSeat: this.replacementSeat,
        expansion: this.expansion, scenario: this.scenario, timers: this.timers, serverNow: Date.now(),
        chat: this.chat, diceCounts: this.diceCounts,
        expansions: EXPANSIONS.filter(entry => isPlayableExpansion(entry.id)),
        game: this.game ? playerView(this.game, viewerId) : undefined
      });
    }
  }
}
