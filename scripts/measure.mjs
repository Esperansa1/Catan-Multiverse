// What the game costs a browser: page weight, data and CPU per move, and CPU while nothing happens.
// Needs a running client and server, such as `docker compose up`. CLIENT_URL and SERVER_URL choose which.
import { chromium } from '@playwright/test';
import { Client } from '@colyseus/sdk';

const CLIENT_URL = process.env.CLIENT_URL ?? 'http://127.0.0.1:8080';
const SERVER_URL = process.env.SERVER_URL ?? 'ws://127.0.0.1:2567';
const MOVES = Number(process.env.MOVES ?? 300), IDLE_MS = 5000;
const pause = ms => new Promise(done => setTimeout(done, ms));
const round = (value, digits = 1) => Number(value.toFixed(digits));

/** Plays the first legal move, so every run plays about the same game. */
class Player {
  static async sit(room) {
    const player = new Player(); player.room = room;
    for (const type of ['identity', 'gameCue', 'resourceMotion', 'error']) room.onMessage(type, () => {});
    room.onMessage('snapshot', view => { player.view = view; });
    room.send('command', { type: 'hello' });
    while (!player.view) await pause(10);
    return player;
  }
  send(command) { this.room.send('command', command); }
  move() {
    const { game, viewerId } = this.view, self = game.players.find(player => player.id === viewerId), { legal } = game;
    const act = action => { this.send({ type: 'action', action }); return true; };
    const owed = game.pending.find(decision => decision.player === viewerId);
    if (owed?.kind === 'discard') {
      const cards = {}; let left = owed.count;
      for (const [card, count] of Object.entries(self.hand)) { cards[card] = Math.min(count, left); left -= cards[card]; }
      return act({ type: 'discard', cards });
    }
    if (game.pending.length || game.players[game.turn].id !== viewerId) return false;
    if (game.phase === 'robber') {
      const hex = legal.robberHexes[0], corners = game.board.hexes[hex].vertices;
      const victim = game.players.find(player => player.id !== viewerId && player.resourceCount > 0 && corners.some(corner => player.settlements.includes(corner) || player.cities.includes(corner)));
      return act({ type: 'moveRobber', hex, victim: victim?.id });
    }
    if (legal.cities[0]) return act({ type: 'upgradeCity', vertex: legal.cities[0] });
    if (legal.settlements[0]) return act({ type: 'placeSettlement', vertex: legal.settlements[0] });
    if (legal.roads[0]) return act({ type: 'placeRoad', edge: legal.roads[0] });
    return act({ type: game.phase === 'roll' ? 'roll' : 'endTurn' });
  }
}
const lastEntry = player => player.view.game.log.at(-1)?.id ?? 0;
/** Moves until `done`; each waits for the server's answer. */
async function play(players, done) {
  for (let count = 0; !done(count) && players[0].view.game.phase !== 'finished'; count++) {
    const before = lastEntry(players[0]);
    if (!players.some(player => player.move())) return;
    for (let waited = 0; lastEntry(players[0]) === before && waited < 2000; waited += 2) await pause(2);
    await pause(15);
  }
}

const browser = await chromium.launch();
const result = {};
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference' });
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  let loaded = 0, frames = 0, frameBytes = 0;
  await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  cdp.on('Network.loadingFinished', event => { loaded += event.encodedDataLength; });
  cdp.on('Network.webSocketFrameReceived', ({ response }) => { frames++; frameBytes += response.opcode === 2 ? Buffer.byteLength(response.payloadData, 'base64') : response.payloadData.length; });
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
  /** Seconds of processor time all processes of the browser have used: scripts, layout and painting. */
  const whole = await browser.newBrowserCDPSession();
  const cpu = async () => (await whole.send('SystemInfo.getProcessInfo')).processInfo.reduce((sum, { cpuTime }) => sum + cpuTime, 0);
  /** Share of one processor core the browser uses while nobody does anything, `settled` ms after the last thing happened. */
  const idle = async (settled = 10_000) => { await pause(settled); const from = await cpu(); await pause(IDLE_MS); return round((await cpu() - from) * 1e5 / IDLE_MS); };

  await page.goto(CLIENT_URL, { waitUntil: 'networkidle' });
  result['menu: first visit, KB'] = round(loaded / 1024, 0);
  loaded = 0;
  await page.reload({ waitUntil: 'networkidle' });
  result['menu: second visit, KB'] = round(loaded / 1024, 0);

  const api = new Client(SERVER_URL), host = await Player.sit(await api.create('game', { name: 'Ada' })), players = [host];
  for (const name of ['Bea', 'Cam', 'Dov']) players.push(await Player.sit(await api.joinById(host.room.roomId, { name })));
  for (const player of players) { player.send({ type: 'ready', value: true }); await pause(50); }
  host.send({ type: 'start' });
  while (!host.view.game) await pause(10);
  loaded = 0;
  await page.goto(`${CLIENT_URL}/?room=${host.room.roomId}`);
  await page.getByRole('button', { name: 'Watch without a seat' }).click();
  await page.locator('.board-camera svg.board').waitFor();
  await page.waitForLoadState('networkidle');
  result['table: files, KB'] = round(loaded / 1024, 0);
  await play(players, count => count >= 40); // the setup and a few turns
  frames = frameBytes = 0;
  const from = await metrics(), fromCpu = await cpu(), start = lastEntry(host); let moves = 0;
  await play(players, count => { moves = count; return count >= MOVES; });
  await pause(1500);
  const to = await metrics(), toCpu = await cpu();
  result['moves measured'] = moves;
  result['log entries at the end'] = lastEntry(host) - start;
  result['network per move, KB'] = round(frameBytes / 1024 / moves, 2);
  result['client script per move, ms'] = round((to.ScriptDuration - from.ScriptDuration) * 1000 / moves, 2);
  result['client main thread per move, ms'] = round((to.TaskDuration - from.TaskDuration) * 1000 / moves, 2);
  result['client CPU with painting per move, ms'] = round((toCpu - fromCpu) * 1000 / moves, 1);
  result['table, just after a move: CPU, % of a core'] = await idle(1500);
  result['table, waiting: CPU, % of a core'] = await idle();

  await page.goto(CLIENT_URL);
  await page.getByRole('button', { name: /Sandbox/ }).click();
  await page.locator('.board-camera svg.board').waitFor();
  await page.keyboard.press('e');
  await page.locator('.dice-rollable').waitFor();
  result['my turn to roll, waiting: CPU, % of a core'] = await idle();
  await page.keyboard.press(' ');
  result['my turn, waiting: CPU, % of a core'] = await idle();
  await page.keyboard.press('r');
  await page.locator('[data-legal-placement="road"]').first().waitFor();
  result['choosing a road spot, waiting: CPU, % of a core'] = await idle();
  await page.keyboard.press('Escape'); await page.keyboard.press('3');
  await page.locator('.tabletop[data-ready]').waitFor();
  result['3D table, waiting: CPU, % of a core'] = await idle();
  await Promise.all(players.map(player => player.room.leave()));
} finally { await browser.close(); }
console.log(JSON.stringify(result, null, 2));
process.exit(0);
