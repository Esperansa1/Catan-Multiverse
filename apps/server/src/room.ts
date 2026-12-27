import { randomInt, randomUUID } from 'node:crypto';
import { Client, CloseCode, Room } from '@colyseus/core';
import {
  Action, DEFAULT_SETTINGS, EXPANSIONS, Expansion, GAME_RULES, GameInput, GameRecord, GameRecorder, GameState, LobbySettings, MAPS, MapDefinition,
  Random, NO_TIMERS, TURN_TIMER_SECONDS, TimerSettings, applyAction, applyInput, createGame, hooksFor, isPlayableExpansion, nextDeadline,
  parseAction, parseSettings, parseTimers, playerView, stampDeadlines, timersForTurn
} from '@hex/rules';
import { COLORS, GENERATED_NAMES, SERVER } from './config.js';
import { E2E_HOOKS, advanceRandomly } from './e2e.js';
import { ResourceMotion, resourceMotions } from './motions.js';
import { createSandboxGame, demoAcceptsTrade, prepareSandboxRobber, prepareSandboxRoll, refillSandbox, rerollWithoutRobber } from './sandbox.js';

interface Seat { id: string; token: string; name: string; color: string; connected: boolean; ready: boolean }
type Incoming = { type: string; [key: string]: unknown };
/** The large parts of a board, which rarely change. A game that changes one makes a new object of it (editHex, editVertex). */
const BOARD_PARTS = ['hexes', 'vertices', 'edges', 'frame'] as const;
/** What a browser that asked for changes only already has. */
interface Known { board?: GameState['board']; lastLogId: number; lists: boolean }
/** A finished game, kept so the table can replay it after a rematch. */
interface FinishedGame { id: number; winner: string; record: GameRecord }
/** The only source of dice, steals and shuffles in a live game. */
const serverRandom: Random = { int: max => randomInt(max) };
const PLAYABLE = EXPANSIONS.filter(entry => isPlayableExpansion(entry.id));
const mostPlayers = (map: MapDefinition): number => Math.max(...map.supportedPlayers);
/** One stepper click from the current value, stopping at either end. The client sends the direction only, so quick clicks add up. */
function stepped(steps: readonly number[], current: number, by: unknown): number {
  if (by !== 1 && by !== -1) throw new Error('Invalid step');
  return steps[Math.max(0, Math.min(steps.length - 1, Math.max(0, steps.indexOf(current)) + by))]!;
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
  private maxPlayers = mostPlayers(MAPS[0]!);
  private replacementSeat?: string;
  private emptyTimer?: ReturnType<typeof setTimeout>;
  private sandbox = false;
  private expansion?: Expansion;
  private scenario = 'base';
  private timers: TimerSettings = NO_TIMERS;
  private timeout?: ReturnType<typeof setTimeout>;
  private chat: { id: number; from: string; text: string }[] = [];
  private chatCount = 0;
  /** Writes down every change to the live game for its replay. Absent in the sandbox and once a game is archived. */
  private recorder?: GameRecorder;
  private finished: FinishedGame[] = [];
  private nextReplayId = 1;
  /** Session id to spectator id. Spectators have no seat and see only what every player can see. */
  private spectators = new Map<string, string>();
  /** By session id: browsers that keep the last snapshot, and get only what changed of its large parts. Others get everything. */
  private known = new Map<string, Known>();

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
    let seat = this.seats.find(s => s.token === options.token);
    if (seat) this.returnToSeat(seat);
    else seat = this.game ? this.takeOverSeat(this.game, options.name) : this.newSeat(options.name);
    if (this.emptyTimer) clearTimeout(this.emptyTimer); // only now: a refused visitor leaves the room empty
    this.sessions.set(client.sessionId, seat.id);
    this.passHost();
    this.sendIdentity(client, seat);
    this.resumeTimers();
    this.publish();
  }

  /** A player comes back to their own seat, which ends any session that still holds it. */
  private returnToSeat(seat: Seat) {
    if (seat.connected) {
      const previousSession = [...this.sessions].find(([, id]) => id === seat.id)?.[0];
      if (previousSession) {
        this.sessions.delete(previousSession);
        this.clients.find(connected => connected.sessionId === previousSession)?.leave(CloseCode.CONSENTED); // a browser that is told so does not take the seat back
      }
    }
    seat.connected = true;
    if (this.replacementSeat === seat.id) this.replacementSeat = undefined; // the approval ends when the owner is back
    const gamePlayer = this.game?.players.find(p => p.id === seat.id);
    if (gamePlayer) gamePlayer.connected = true;
  }

  /** Someone new takes the seat the host opened during a game. The new token locks out the player who left. */
  private takeOverSeat(game: GameState, name?: string): Seat {
    if (!this.replacementSeat) throw new Error('Game already started');
    const seat = this.seats.find(s => s.id === this.replacementSeat);
    if (!seat || seat.connected) throw new Error('Replacement unavailable');
    seat.token = randomUUID(); seat.connected = true; seat.name = this.cleanName(name);
    if (this.recorder) this.game = game = this.recorder.apply(game, { kind: 'rename', player: seat.id, name: seat.name });
    const gamePlayer = game.players.find(p => p.id === seat.id)!;
    gamePlayer.name = seat.name; gamePlayer.connected = true;
    this.replacementSeat = undefined;
    return seat;
  }

  private newSeat(name?: string): Seat {
    if (this.seats.length >= this.seatLimit()) throw new Error('Lobby is full');
    const seat: Seat = { id: randomUUID(), token: randomUUID(), name: this.cleanName(name), color: COLORS[this.seats.length]!, connected: true, ready: false };
    this.seats.push(seat);
    if (this.sandbox) this.game = createSandboxGame(seat, this.mapId, this.seed);
    return seat;
  }

  onLeave(client: Client) {
    this.known.delete(client.sessionId);
    if (this.spectators.delete(client.sessionId)) { this.publish(); return; }
    const id = this.sessions.get(client.sessionId);
    if (!id) return;
    this.sessions.delete(client.sessionId);
    const seat = this.seats.find(s => s.id === id);
    if (seat) { seat.connected = false; seat.ready = false; }
    if (this.game) {
      const gamePlayer = this.game.players.find(p => p.id === id);
      if (gamePlayer) gamePlayer.connected = false;
    }
    this.passHost();
    this.resumeTimers();
    this.publish();
    if (!this.seats.some(s => s.connected)) this.emptyTimer = setTimeout(() => this.disconnect(), SERVER.emptyRoomLifetimeMs);
  }

  /** Without its host a table could not start, or replace a missing player: the first connected seat takes over. */
  private passHost() {
    if (!this.seats.some(s => s.id === this.hostId && s.connected)) this.hostId = this.seats.find(s => s.connected)?.id ?? this.hostId;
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
      const host = id === this.hostId;
      if (message.type === 'getReplay') { this.sendReplay(client, message.id); return; }
      if (message.type === 'action' && this.game) { this.play(this.game, id, message.action); return; }
      if (message.type === 'hello') {
        if (!spectator) this.sendIdentity(client, this.seatOf(id));
        // From here on the browser listens; what was sent before may be lost, so it starts with everything.
        if (message.changesOnly === true) this.known.set(client.sessionId, { lastLogId: 0, lists: false });
      }
      else if (message.type === 'chat') this.say(id, message.text);
      else if (message.type === 'ready' && !this.game) this.seatOf(id).ready = Boolean(message.value);
      else if (message.type === 'rename' && !this.game) this.rename(id, message.name);
      else if (message.type === 'configure' && !this.game && host) {
        this.configure(message);
        this.seats.forEach(s => s.ready = false);
      } else if (message.type === 'removeSeat' && !this.game && host) this.removeSeat(id, message.playerId);
      else if (message.type === 'start' && !this.game && host) {
        if (this.seats.length < SERVER.minPlayers || this.seats.some(s => !s.connected || !s.ready)) throw new Error(`At least ${SERVER.minPlayers} players must be here, and all of them ready`);
        this.startGame();
      } else if (message.type === 'rematch' && this.game?.phase === 'finished' && !this.sandbox && host) {
        if (this.seats.some(s => !s.connected)) throw new Error('Every player must be connected for a rematch');
        this.startGame();
      } else if (message.type === 'sandbox' && this.sandbox && this.game && host) this.game = this.sandboxCommand(this.game, id, message);
      else if (message.type === 'e2eAdvance' && E2E_HOOKS && this.game && host) {
        const now = Date.now();
        this.game = advanceRandomly(this.game, Number(message.steps) || 0, serverRandom, (game, actor, action) =>
          this.advance(game, { kind: 'action', actor, action, now }), message.untilMyTurn ? id : undefined);
        this.schedule();
      } else if (message.type === 'e2eState' && E2E_HOOKS && this.sandbox && host) {
        // Sandbox tables only, so a loaded state never reaches a recorded game.
        this.game = message.state as GameState;
      } else if (message.type === 'replaceSeat' && this.game && host) {
        const seat = this.seats.find(s => s.id === message.playerId && !s.connected);
        if (!seat) throw new Error('Select a disconnected seat');
        this.replacementSeat = seat.id;
      } else throw new Error('Command unavailable');
      this.publish();
    } catch (error) {
      client.send('error', { message: error instanceof Error ? error.message : 'Action failed' });
    }
  }

  private seatOf(id: string): Seat { return this.seats.find(s => s.id === id)!; }

  /** Tell a joining browser who it is. A spectator has no seat token to store. */
  private sendIdentity(client: Client, seat: Seat) {
    client.send('identity', { token: seat.token, roomId: this.roomId });
  }

  private sendReplay(client: Client, replayId: unknown) {
    const entry = this.finished.find(game => game.id === replayId);
    if (!entry) throw new Error('Replay unavailable');
    client.send('replay', { id: entry.id, record: entry.record });
  }

  private say(from: string, raw: unknown) {
    const text = String(raw ?? '').trim().slice(0, SERVER.chatMaxLength);
    if (!text) throw new Error('Message is empty');
    this.chat = [...this.chat, { id: ++this.chatCount, from, text }].slice(-SERVER.chatHistory);
  }

  private rename(id: string, raw: unknown) {
    const name = String(raw ?? '').trim().slice(0, SERVER.nameMaxLength);
    if (!name) throw new Error('Name is empty');
    this.seatOf(id).name = name;
  }

  private removeSeat(hostId: string, playerId: unknown) {
    const index = this.seats.findIndex(s => s.id === playerId && !s.connected && s.id !== hostId);
    if (index < 0) throw new Error('Select an offline seat');
    this.seats.splice(index, 1);
    this.seats.forEach((seat, i) => { seat.color = COLORS[i]!; }); // the table paints by seat order
  }

  private sandboxCommand(game: GameState, id: string, message: Incoming): GameState {
    switch (message.command) {
      case 'refill': return refillSandbox(game, id);
      case 'roll': return prepareSandboxRoll(game, id);
      case 'robber': return prepareSandboxRobber(game, id);
      case 'map': {
        const map = MAPS.find(m => m.id === message.mapId);
        if (!map?.supportedPlayers.includes(GAME_RULES.minPlayers) || map.expansions.length) throw new Error('Sandbox map unavailable');
        this.mapId = map.id;
        break;
      }
      case 'reset': break;
      default: throw new Error('Unknown sandbox command');
    }
    if (message.newSeed === true) this.seed = randomInt(1, SERVER.maxMapSeed);
    return createSandboxGame(this.seats[0]!, this.mapId, this.seed);
  }

  /** Apply a player's action, then show everyone the new state and what moved. */
  private play(previous: GameState, id: string, raw: unknown) {
    if (previous.players.some(p => !p.connected)) throw new Error('Game paused until players reconnect or are replaced');
    const action = parseAction(raw, previous);
    const now = Date.now();
    let tradePartner = action.type === 'acceptTrade' ? action.partnerId : undefined;
    let next: GameState;
    if (this.sandbox) {
      next = action.type === 'roll' ? rerollWithoutRobber(previous, id, action, serverRandom) : applyAction(previous, id, action, serverRandom);
      if (action.type === 'endTurn') next = prepareSandboxRoll(next, id);
      if (action.type === 'offerTrade') ({ state: next, partnerId: tradePartner } = demoAcceptsTrade(next, id));
      next = stampDeadlines(next, previous, now);
    } else {
      if (!this.recorder) throw new Error('The game is over');
      next = this.recorder.apply(previous, { kind: 'action', actor: id, action, now });
    }
    const motions = resourceMotions(previous, next, action, id, tradePartner);
    this.game = next;
    this.schedule();
    this.publish();
    this.broadcastPlay(action, id, motions, tradePartner);
  }

  private broadcastPlay(action: Action, id: string, motions: ResourceMotion[], tradePartner?: string) {
    for (const peer of this.clients) peer.send('gameCue', { action: action.type });
    if (!motions.length) return;
    // Trade terms can include a private counter-offer: only the two parties see which cards moved.
    const faceDown = motions.map(motion => ({ ...motion, resource: undefined }));
    for (const peer of this.clients) peer.send('resourceMotion',
      tradePartner && ![id, tradePartner].includes(this.sessions.get(peer.sessionId) ?? '') ? faceDown : motions);
  }

  /** Change the game by one input, writing it down while the game is recorded. */
  private advance(game: GameState, input: GameInput): GameState {
    return this.recorder ? this.recorder.apply(game, input) : applyInput(game, input, serverRandom);
  }

  /** Deal a new game for the seated players with the current settings, and start recording it. */
  private startGame() {
    // Every game gets fresh terrain and numbers on the chosen map's shape.
    this.seed = randomInt(1, SERVER.maxMapSeed);
    const dealt = createGame(this.seats.map(({ id, name, color }) => ({ id, name, color })), this.mapId, this.seed,
      this.expansions(), this.scenario, randomInt(1, SERVER.maxMapSeed), this.timers, this.settings);
    this.game = stampDeadlines(dealt, undefined, Date.now());
    this.recorder = new GameRecorder(this.game, serverRandom);
    this.replacementSeat = undefined;
    this.schedule();
  }

  /** Keep a finished game's record for its replay, once, and stop recording. */
  private archiveFinished() {
    const game = this.game;
    if (!this.recorder || game?.phase !== 'finished') return;
    const winner = game.players.find(p => p.id === game.winner)?.name ?? '';
    this.finished = [...this.finished, { id: this.nextReplayId++, winner, record: this.recorder.record }]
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
      if (this.seats.length > mostPlayers(chosen)) throw new Error('Too many players for this map');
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
    const chosen = { expansions: this.expansions(), scenarioId: this.scenario };
    return hooksFor(chosen).targetScore({ ...chosen, players: [] } as unknown as GameState);
  }

  /** The chosen expansion as the list a game is dealt with. */
  private expansions(): Expansion[] { return this.expansion ? [this.expansion] : []; }

  private chooseExpansion(expansion: unknown, scenario: unknown) {
    if (expansion === null || expansion === undefined || expansion === '') {
      this.expansion = undefined; this.scenario = 'base';
      if (MAPS.find(m => m.id === this.mapId)?.expansions.length) this.mapId = MAPS[0]!.id;
      return;
    }
    const entry = EXPANSIONS.find(candidate => candidate.id === expansion);
    if (!entry || !isPlayableExpansion(entry.id)) throw new Error('Expansion unavailable');
    if (typeof scenario !== 'string' || !entry.scenarios.includes(scenario)) throw new Error('Scenario unavailable');
    const maxPlayers = entry.maxPlayers ?? SERVER.maxPlayers;
    if (this.seats.length > maxPlayers) throw new Error('Too many players for this expansion');
    const map = MAPS.find(m => m.expansions.includes(entry.id) && m.scenario === scenario);
    if (map) {
      // An expansion scenario plays on its own map.
      if (this.seats.length > mostPlayers(map)) throw new Error('Too many players for this scenario');
      this.mapId = map.id;
    } else {
      const fits = (m: MapDefinition) => !m.expansions.length && mostPlayers(m) <= maxPlayers;
      if (!fits(MAPS.find(m => m.id === this.mapId)!)) this.mapId = MAPS.find(fits)!.id;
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
      try {
        this.game = this.advance(this.game, { kind: 'expire', now: Date.now() });
      } catch (error) {
        // A turn the rules cannot force to end is a rules bug: it stays open instead of stopping the server.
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
    if (this.game?.players.every(p => p.connected)) this.game = this.advance(this.game, { kind: 'restamp', now: Date.now() });
    this.schedule();
  }

  private publish() {
    this.archiveFinished();
    const replays = this.finished.map(({ id, winner }) => ({ id, winner }));
    for (const client of this.clients) {
      const spectator = this.spectators.has(client.sessionId);
      const viewerId = this.sessions.get(client.sessionId) ?? this.spectators.get(client.sessionId);
      if (!viewerId) continue;
      const known = this.known.get(client.sessionId), lists = known?.lists ? {} : { maps: MAPS, expansions: PLAYABLE };
      if (known) known.lists = true;
      client.send('snapshot', {
        ...lists, roomId: this.roomId, viewerId, hostId: this.hostId, sandbox: this.sandbox, spectator, replays,
        seats: this.seats.map(({ id, name, color, connected, ready }) => ({ id, name, color, connected, ready })),
        mapId: this.mapId, seed: this.seed, replacementSeat: this.replacementSeat,
        maxPlayers: this.maxPlayers, settings: this.settings, defaultTarget: this.defaultTarget(),
        expansion: this.expansion, scenario: this.scenario, timers: this.timers, serverNow: Date.now(),
        chat: this.chat,
        game: this.game && this.gameFor(this.game, viewerId, known)
      });
    }
  }

  /**
   * The game as a viewer sees it. A browser that keeps its last snapshot gets the parts of the board that changed and the
   * new log entries (`logAfter`): the board and the log are nearly all of a snapshot, and most moves touch neither.
   */
  private gameFor(game: GameState, viewerId: string, known?: Known) {
    const view = playerView(game, viewerId);
    if (!known) return view;
    const before = known.board, logAfter = before?.edges === game.board.edges ? known.lastLogId : undefined; // a new game has new edges
    known.board = game.board; known.lastLogId = view.log.at(-1)?.id ?? 0;
    const board = Object.fromEntries(Object.entries(view.board).filter(([part]) =>
      !BOARD_PARTS.some(name => name === part && before?.[name] === game.board[name])));
    return { ...view, board, log: logAfter === undefined ? view.log : view.log.filter(entry => entry.id > logAfter), logAfter };
  }
}
