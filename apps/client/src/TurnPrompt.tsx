import { Countdown } from './Countdown';
import { usePop } from './motion';
import type { VisibleGame } from './types';

const NAME_ROOM = 14;

/** The sign is small on a phone, and the end of its line says what is done. */
const short = (name: string) => name.length > NAME_ROOM ? `${name.slice(0, NAME_ROOM - 1)}…` : name;
/** What the table waits for, in a few words; `mine` when it waits for this viewer. */
export function waitingFor(game: VisibleGame, viewerId: string, robbing: boolean): { text: string; mine: boolean } {
  const away = game.players.filter(player => !player.connected);
  if (away.length) return { mine: false, text: `Paused: ${away.length > 1 ? `${away.length} players are` : `${short(away[0]!.name)} is`} offline` };
  const own = game.pending.find(decision => decision.player === viewerId);
  if (own) return { mine: true, text: own.kind === 'discard' ? `Discard ${own.count} cards` : 'Make your choice' };
  // Owed decisions come first, whoever's turn it is: the game stands still until they are made.
  const owing = game.players.filter(player => game.pending.some(decision => decision.player === player.id));
  if (owing.length) return { mine: false, text: `${owing.length > 1 ? `${owing.length} players are` : `${short(owing[0]!.name)} is`} ${
    game.pending.every(decision => decision.kind === 'discard') ? 'discarding' : 'deciding'}` };
  const active = game.players[game.turn]!;
  if (active.id !== viewerId) return { mine: false, text: `Waiting for ${short(active.name)}` };
  const { roads, robberHexes, extensions } = game.legal;
  // The second round places a city in some expansions.
  const laterBuilding = game.setupStep >= game.players.length && game.expansions.some(id => id === 'citiesKnights' || id === 'tradersBarbarians');
  const movable = [...robberHexes.length ? ['robber'] : [], ...extensions.some(action => /Pirate$/.test(action.command)) ? ['pirate'] : []];
  const asks: Record<string, string> = {
    setupSettlement: `Place ${laterBuilding ? 'your next building' : 'a settlement'}`,
    setupRoad: `Place a ${[...roads.length ? ['road'] : [], ...extensions.length ? ['ship'] : []].join(' or ')}`,
    roll: 'Your turn: roll the dice',
    robber: movable.length && !robbing ? `Move the ${movable.join(' or ')}` : 'Choose whom to rob'
  };
  return { mine: true, text: asks[game.phase] ?? (game.partnerOf === undefined ? 'Your turn' : 'Your paired turn') };
}

/** By the dice: what the table waits for, and the time left. */
export function TurnPrompt({ game, viewerId, robbing, deadline, clockOffset }: { game: VisibleGame; viewerId: string; robbing: boolean; deadline?: number; clockOffset: number }) {
  const { text, mine } = waitingFor(game, viewerId, robbing), pop = usePop(text);
  if (game.phase === 'finished') return null;
  // Only the words are spoken: the timer a screen reader finds is the one on the islet.
  return <div className={`turn-prompt ${mine ? 'turn-prompt-mine' : ''} ${pop ?? ''}`}><span role="status">{text}</span>
    {deadline !== undefined && <b aria-hidden><Countdown deadline={deadline} offset={clockOffset} label="Time left"/></b>}</div>;
}
