import { Client, type Room } from '@colyseus/sdk';
import type { Snapshot } from '../../apps/client/src/types';

const SERVER_URL = `ws://127.0.0.1:${process.env.E2E_SERVER_PORT ?? 2567}`;

/** A player without a browser: it is ready at once, places its own starting pieces, and otherwise does what the test says. */
export class Bot {
  snapshot!: Snapshot;
  private constructor(readonly room: Room) {}

  static host = async (name: string) => Bot.sit(await new Client(SERVER_URL).create('game', { name }));
  static join = async (url: string, name: string) => Bot.sit(await new Client(SERVER_URL).joinById(new URL(url).searchParams.get('room')!, { name }));
  private static sit(room: Room): Bot {
    const bot = new Bot(room);
    for (const type of ['identity', 'gameCue', 'resourceMotion', 'error']) bot.room.onMessage(type, () => undefined);
    bot.room.onMessage('snapshot', (snapshot: Snapshot) => { bot.snapshot = snapshot; bot.placeStart(); });
    bot.send({ type: 'ready', value: true });
    return bot;
  }
  send(command: object) { this.room.send('command', command); }
  act(action: object) { this.send({ type: 'action', action }); }

  private placeStart() {
    const game = this.snapshot.game;
    if (!game?.phase.startsWith('setup') || game.players[game.turn]!.id !== this.snapshot.viewerId) return;
    const { settlements, roads, extensions } = game.legal;
    this.act(settlements[0] ? { type: 'placeSettlement', vertex: settlements[0] }
      : roads[0] ? { type: 'placeRoad', edge: roads[0] } : extensions[0]!);
  }
}
