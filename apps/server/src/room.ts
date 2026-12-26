import { randomInt, randomUUID } from 'node:crypto';
import { Client, Room } from '@colyseus/core';
import {
  Action, DEFAULT_SETTINGS, EXPANSIONS, Expansion, GAME_RULES, GameRecord, GameRecorder, GameState, LobbySettings, MAPS, Random, TIMER_PRESETS,
  TURN_TIMER_SECONDS, TimerSettings, amount,
  applyAction, createGame, hooksFor, isPlayableExpansion, nextDeadline, parseAction, parseSettings, parseTimers, playerView, resolveExpiry,
  stampDeadlines, timersForTurn
} from '@hex/rules';
import { COLORS, GENERATED_NAMES, SERVER } from './config.js';
import { E2E_HOOKS, advanceRandomly } from './e2e.js';
import { createSandboxGame, prepareSandboxRobber, prepareSandboxRoll, refillSandbox, rerollWithoutRobber } from './sandbox.js';

interface Seat { id: string; token: string; name: string; color: string; connected: boolean; ready: boolean }
type Incoming = { type: string; [key: string]: unknown };
/** A finished game, kept so the table can replay it after a rematch. */
interface FinishedGame { id: number; endedAt: number; winner: string; record: GameRecord }
/** The only source of dice, steals and shuffles in a live game. */
const serverRandom: Random = { int: max => randomInt(max) };
/** One stepper click from the current value, stopping at either end. The client sends the direction only, so quick clicks add up. */
function stepped(steps: readonly number[], current: number, by: unknown): number {
  if (by !== 1 && by !== -1) throw new Error('Invalid step');
  return steps[Math.max(0, Math.min(steps.length - 1, Math.max(0, steps.indexOf(current)) + by))]!;
}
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
  maxClients = SERVER.maxPlayers + SERVER.reconnectAllowance + SERVER.maxSpectators;
  private seats: Seat[] = [];
  private sessions = new Map<string, string>();
  private hostId = '';
  private game?: GameState;
  private mapId = MAPS[0]!.id;
  private seed = randomInt(1, SERVER.maxMapSeed);
  private settings: LobbySettings = { ...DEFAULT_SETTINGS };
  /** Seats the host opened, within what the map supports. */
  private maxPlayers = Math.max(...MAPS[0]!.supportedPlayers);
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
  /** Writes down every change to the live game for its replay. Absent in the sandbox and once a game is archived. */
  private recorder?: GameRecorder;
  private finished: FinishedGame[] = [];
  private nextReplayId = 1;
  /** Session id to spectator id. Spectators have no seat and see only what every player can see. */
  private spectators = new Map<string, string>();

  onCreate(options: { sandbox?: boolean }) {
    this.sandbox = options?.sandbox === true;
    this.autoDispose = false;
    this.onMessage('command', (client, message: Incoming) => this.handle(client, message));
  }

  onJoin(client: Client, options: { name?: string; token?: string; spectate?: boolean }) {
    if (options?.spectate === true) {
      if (this.sandbox) throw new Error('A sandbox table cannot be watched');
      if (this.spectators.size >= SERVER.maxSpectators) throw new Error('No room for more spectators');
      this.spectators.set(client.sessionId, `spectator:${client.sessionId}`);
      this.publish();
      return;
    }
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
      if (this.recorder) this.game = this.recorder.apply(this.game, { kind: 'rename', player: seat.id, name: seat.name });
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
    if (this.spectators.delete(client.sessionId)) { this.publish(); return; }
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

  private cleanName(name?: unknown): string {
    return String(name ?? '').trim().slice(0, SERVER.nameMaxLength) || this.generatedName();
  }

  /** A name nobody at the table has, such as "Captain Cedar". */
  private generatedName(): string {
    const taken = new Set(this.seats.map(s => s.name));
    const all = GENERATED_NAMES.titles.flatMap(title => GENERATED_NAMES.words.map(word => `${title} ${word}`)).filter(n => !taken.has(n));
    return all[randomInt(all.length)] ?? 'Player';
  }

  private handle(client: Client, message: Incoming) {
    const spectator = this.spectators.has(client.sessionId);
    const id = this.sessions.get(client.sessionId) ?? this.spectators.get(client.sessionId);
    if (!id || !message || typeof message.type !== 'string') return;
    try {
      if (spectator && message.type !== 'hello' && message.type !== 'getReplay') throw new Error('Spectators cannot play');
      if (message.type === 'getReplay') {
        const entry = this.finished.find(game => game.id === message.id);
        if (!entry) throw new Error('Replay unavailable');
        client.send('replay', { id: entry.id, record: entry.record });
        return;
      } else if (message.type === 'hello' && spectator) {
        // A spectator has no seat token to store.
      } else if (message.type === 'hello') {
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
      } else if (message.type === 'rename' && !this.game) {
        const name = String(message.name ?? '').trim().slice(0, SERVER.nameMaxLength);
        if (!name) throw new Error('Name is empty');
        this.seats.find(s => s.id === id)!.name = name;
      } else if (message.type === 'configure' && !this.game && id === this.hostId) {
        this.configure(message);
        this.seats.forEach(s => s.ready = false);
      } else if (message.type === 'removeSeat' && !this.game && id === this.hostId) {
        const index = this.seats.findIndex(s => s.id === message.playerId && !s.connected && s.id !== id);
        if (index < 0) throw new Error('Select an offline seat');
        this.seats.splice(index, 1);
      } else if (message.type === 'start' && !this.game && id === this.hostId) {
        if (this.seats.length < SERVER.minPlayers || this.seats.some(s => !s.connected || !s.ready)) throw new Error('All 3–4 players must be ready');
        this.startGame();
      } else if (message.type === 'rematch' && this.game?.phase === 'finished' && !this.sandbox && id === this.hostId) {
        if (this.seats.some(s => !s.connected)) throw new Error('Every player must be connected for a rematch');
        this.startGame();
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
      } else if (message.type === 'e2eAdvance' && E2E_HOOKS && this.game && id === this.hostId) {
        const now = Date.now();
        this.game = advanceRandomly(this.game, Number(message.steps) || 0, serverRandom, (game, actor, action) =>
          this.recorder ? this.recorder.apply(game, { kind: 'action', actor, action, now })
            : stampDeadlines(applyAction(game, actor, action, serverRandom), game, now), message.untilMyTurn ? id : undefined);
        this.schedule();
      } else if (message.type === 'e2eState' && E2E_HOOKS && this.sandbox && id === this.hostId) {
        // Sandbox tables only, so a loaded state never reaches a recorded game.
        this.game = message.state as GameState;
      } else if (message.type === 'replaceSeat' && this.game && id === this.hostId) {
        const seat = this.seats.find(s => s.id === message.playerId && !s.connected);
        if (!seat) throw new Error('Select a disconnected seat');
        this.replacementSeat = seat.id;
      } else if (message.type === 'action' && this.game) {
        if (this.game.players.some(p => !p.connected)) throw new Error('Game paused until players reconnect or are replaced');
        const action = parseAction(message.action, this.game);
        const previous = this.game;
        const now = Date.now();
        if (!this.sandbox && !this.recorder) throw new Error('The game is over');
        let next = !this.sandbox ? this.recorder!.apply(previous, { kind: 'action', actor: id, action, now })
          : action.type === 'roll' ? rerollWithoutRobber(previous, id, action, serverRandom)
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
        // A recorded action is stamped by the recorder; the sandbox stamps here.
        this.game = this.sandbox ? stampDeadlines(next, previous, now) : next;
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

  /** Deal a new game for the seated players with the current settings, and start recording it. */
  private startGame() {
    // Every game gets fresh terrain and numbers on the chosen map's shape.
    this.seed = randomInt(1, SERVER.maxMapSeed);
    const dealt = createGame(this.seats.map(({ id, name, color }) => ({ id, name, color })), this.mapId, this.seed,
      this.expansion ? [this.expansion] : [], this.scenario, randomInt(1, SERVER.maxMapSeed), this.timers, this.settings);
    this.game = stampDeadlines(dealt, undefined, Date.now());
    this.recorder = new GameRecorder(this.game, serverRandom);
    this.diceCounts = {};
    this.replacementSeat = undefined;
    this.schedule();
  }

  /** Keep a finished game's record for its replay, once, and stop recording. */
  private archiveFinished() {
    const game = this.game;
    if (!this.recorder || game?.phase !== 'finished') return;
    const winner = game.players.find(p => p.id === game.winner)?.name ?? '';
    this.finished = [...this.finished, { id: this.nextReplayId++, endedAt: Date.now(), winner, record: this.recorder.record }]
      .slice(-SERVER.replayHistory);
    this.recorder = undefined;
  }

  /** Room size: the host's max players, which stays within what the chosen map supports. */
  private seatLimit(): number {
    return Math.min(SERVER.maxPlayers, this.maxPlayers);
  }

  /** Apply the host's lobby choices. Every field is optional and checked; a bad one rejects the whole update. */
  private configure(message: Incoming) {
    const before = { mapId: this.mapId, expansion: this.expansion, scenario: this.scenario, maxPlayers: this.maxPlayers, timers: this.timers, settings: this.settings };
    try { this.applyConfiguration(message, before); }
    catch (error) { Object.assign(this, before); throw error; }
  }

  private applyConfiguration(message: Incoming, before: { mapId: string; expansion?: Expansion; scenario: string }) {
    if ('mapId' in message) {
      const chosen = MAPS.find(m => m.id === message.mapId);
      if (!chosen) throw new Error('Unknown map');
      if (this.seats.length > Math.max(...chosen.supportedPlayers)) throw new Error('Too many players for this map');
      this.mapId = chosen.id;
    }
    if ('expansion' in message) this.chooseExpansion(message.expansion, message.scenario);
    const supported = MAPS.find(m => m.id === this.mapId)!.supportedPlayers;
    // A new map opens all the seats it supports; the host may then lower it.
    if (this.mapId !== before.mapId) this.maxPlayers = Math.max(...supported);
    if ('maxPlayers' in message) {
      if (!supported.includes(message.maxPlayers as number)) throw new Error('This map does not support that many players');
      if (this.seats.length > (message.maxPlayers as number)) throw new Error('More players are already seated');
      this.maxPlayers = message.maxPlayers as number;
    }
    if ('maxPlayersStep' in message) this.maxPlayers = stepped(supported.filter(n => n >= this.seats.length), this.maxPlayers, message.maxPlayersStep);
    if ('timers' in message) this.timers = parseTimers(message.timers);
    if ('timerStep' in message) this.timers = timersForTurn(stepped(TURN_TIMER_SECONDS, this.timers.turnMs / 1000, message.timerStep));
    // A new mode or scenario starts from its own points to win.
    if (this.expansion !== before.expansion || this.scenario !== before.scenario) this.settings = { ...this.settings, targetScore: undefined };
    if ('settings' in message) this.settings = parseSettings(message.settings, this.settings);
    if ('toggleRule' in message) {
      const rule = message.toggleRule as keyof LobbySettings;
      if (typeof this.settings[rule] !== 'boolean') throw new Error('Unknown house rule');
      this.settings = { ...this.settings, [rule]: !this.settings[rule] };
    }
  }

  /** Points to win for the chosen mode and scenario when the host has not set them. */
  private defaultTarget(): number {
    return hooksFor({ expansions: this.expansion ? [this.expansion] : [], scenarioId: this.scenario })
      .targetScore({ expansions: this.expansion ? [this.expansion] : [], scenarioId: this.scenario, players: [] } as unknown as GameState);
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
      const now = Date.now();
      try {
        this.game = this.recorder ? this.recorder.apply(previous, { kind: 'expire', now })
          : stampDeadlines(resolveExpiry(previous, now, serverRandom), previous, now);
      } catch (error) {
        // Known gap (Barbarian Attack): a turn the rules cannot force to end stays open instead of stopping the server.
        console.error('Timer expiry failed', error);
        this.publish();
        return;
      }
      this.schedule();
      this.publish();
    }, Math.max(0, due - Date.now()));
  }

  /** Give every step a fresh clock after the table was paused. */
  private resumeTimers() {
    if (!this.game || this.game.players.some(p => !p.connected)) { this.schedule(); return; }
    if (this.recorder) this.game = this.recorder.apply(this.game, { kind: 'restamp', now: Date.now() });
    else {
      const cleared = structuredClone(this.game);
      cleared.deadline = undefined;
      for (const d of cleared.pending) d.deadline = undefined;
      this.game = stampDeadlines(cleared, undefined, Date.now());
    }
    this.schedule();
  }

  private publish() {
    this.archiveFinished();
    const replays = this.finished.map(({ id, endedAt, winner }) => ({ id, endedAt, winner }));
    for (const client of this.clients) {
      const spectator = this.spectators.has(client.sessionId);
      const viewerId = this.sessions.get(client.sessionId) ?? this.spectators.get(client.sessionId);
      if (!viewerId) continue;
      client.send('snapshot', {
        roomId: this.roomId, viewerId, hostId: this.hostId, sandbox: this.sandbox, spectator, spectators: this.spectators.size, replays,
        seats: this.seats.map(({ id, name, color, connected, ready }) => ({ id, name, color, connected, ready })),
        mapId: this.mapId, seed: this.seed, maps: MAPS, replacementSeat: this.replacementSeat,
        maxPlayers: this.maxPlayers, settings: this.settings, defaultTarget: this.defaultTarget(),
        expansion: this.expansion, scenario: this.scenario, timers: this.timers, serverNow: Date.now(),
        chat: this.chat, diceCounts: this.diceCounts,
        expansions: EXPANSIONS.filter(entry => isPlayableExpansion(entry.id)),
        game: this.game ? playerView(this.game, viewerId) : undefined
      });
    }
  }
}
