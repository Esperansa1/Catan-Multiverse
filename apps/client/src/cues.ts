import { GAME_RULES, rollTotal } from '@hex/rules';
import { clientModulesFor } from './modules';
import type { SoundCue } from './sound';
import type { SelfPlayer, Snapshot, VisibleGame } from './types';

/** Whoever has all but this many of the points to win keeps the table on its toes. */
const NEAR_WIN = 1;
/** More than this at once is noise, not news. */
const MOST_AT_ONCE = 3;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const rolls = (game: VisibleGame) => Object.values(game.diceCounts).reduce((sum, count) => sum + count, 0);
const count = (game: VisibleGame, piece: 'roads' | 'settlements' | 'cities') => game.players.reduce((sum, player) => sum + player[piece].length, 0);
const owed = (game: VisibleGame, viewer: string) => game.pending.filter(decision => decision.player === viewer).map(decision => decision.id);

/**
 * What can be heard between two snapshots, the most important first. Working it out from the state, not from the
 * players' actions, also covers what a timer does for an absent player, and what a move leads to.
 */
export function cuesBetween(before: Snapshot | undefined, after: Snapshot): SoundCue[] {
  const viewer = after.viewerId, now = after.game, was = before?.game;
  const myTurn = (game?: VisibleGame) => game?.players[game.turn]?.id === viewer;
  const turn: SoundCue[] = myTurn(now) && !myTurn(was) && now!.phase !== 'finished' ? ['turn'] : [];
  if (!before) return turn; // just joined: what is on the table is not news
  const cues: SoundCue[] = [];
  const hear = (cue: SoundCue, when: boolean | undefined) => { if (when) cues.push(cue); };
  if (now && was?.board.edges === now.board.edges) {
    const rolled = rolls(now) > rolls(was);
    if (now.winner && !was.winner) return [now.winner === viewer ? 'win' : 'gameOver'];
    hear('dice', rolled);
    hear('seven', rolled && rollTotal(now.dice ?? []) === GAME_RULES.robberRoll);
    const hand = (game: VisibleGame) => (game.players.find(player => player.id === viewer) as SelfPlayer | undefined)?.hand;
    const cards = (game: VisibleGame) => Object.values(hand(game) ?? {}).reduce((sum, n) => sum + n, 0);
    if (now.board.robber !== was.board.robber) cues.push(!myTurn(was) && cards(now) < cards(was) ? 'robbed' : 'robber');
    const lostCity = count(now, 'cities') < count(was, 'cities'); // it became a settlement, which is no news
    hear('crumble', lostCity || count(now, 'roads') < count(was, 'roads'));
    hear('settlement', !lostCity && count(now, 'settlements') > count(was, 'settlements'));
    hear('city', count(now, 'cities') > count(was, 'cities'));
    hear('build', count(now, 'roads') > count(was, 'roads'));
    hear('knight', now.players.some((player, i) => player.playedKnights > was.players[i]!.playedKnights));
    for (const module of clientModulesFor(now.expansions)) {
      const [a, b] = [was, now].map(game => game.moduleState[module.id] as Record<string, unknown> | undefined ?? {}) as [Record<string, unknown>, Record<string, unknown>];
      // Ending a turn clears counters: that is bookkeeping, except where the expansion says it is not.
      const changed = module.cues?.find(({ field, atTurnEnd }) => (now.turn === was.turn || atTurnEnd) && !same(a[field], b[field]));
      if (changed) cues.push(changed.cue);
    }
    const moved = (['longestRoad', 'largestArmy'] as const).filter(award => now[award] !== was[award]);
    hear('lost', moved.some(award => was[award] === viewer));
    hear('award', moved.some(award => now[award] && was[award] !== viewer));
    const near = now.targetScore - NEAR_WIN;
    hear('nearWin', !now.phase.startsWith('setup') && now.players.some((player, i) => player.victoryPoints >= near && was.players[i]!.victoryPoints < near));
    const known = new Set(was.offers.map(offer => offer.id));
    for (const offer of now.offers) if (!known.has(offer.id)) hear(offer.from === viewer ? 'trade' : 'offer', true);
    // Only the player who made an offer waits for the answers to it.
    const answers = (game: VisibleGame, status: string) => game.offers.filter(offer => offer.from === viewer && known.has(offer.id)).flatMap(offer => Object.values(offer.responses)).filter(reply => reply.status === status).length;
    for (const [status, cue] of [['accepted', 'accepted'], ['rejected', 'declined']] as const) hear(cue, answers(now, status) > answers(was, status));
    const old = owed(was, viewer);
    hear('attention', !myTurn(now) && owed(now, viewer).some(id => !old.includes(id)));
  } else hear('start', !!now);
  if (!now && !was) {
    const all = (snapshot: Snapshot) => snapshot.seats.length > 1 && snapshot.seats.every(seat => seat.ready);
    const ready = (snapshot: Snapshot) => snapshot.seats.filter(seat => seat.ready && seat.id !== viewer).length;
    if (all(after) && !all(before)) cues.push('allReady'); else hear('ready', ready(after) > ready(before));
    // The host hears the click itself.
    const choices = ({ mapId, scenario, settings, timers, maxPlayers }: Snapshot) => [mapId, scenario, settings, timers, maxPlayers];
    hear('toggle', after.hostId !== viewer && !same(choices(after), choices(before)));
  }
  cues.push(...turn);
  const online = (snapshot: Snapshot) => snapshot.seats.filter(seat => seat.connected && seat.id !== viewer).length;
  hear('join', online(after) > online(before));
  hear('leave', online(after) < online(before));
  const lastChat = after.chat.at(-1);
  hear('chat', !!lastChat && lastChat.id > (before.chat.at(-1)?.id ?? 0) && lastChat.from !== viewer);
  return cues.slice(0, MOST_AT_ONCE);
}
