import { useEffect, useRef, useState } from 'react';
import { GAME_RULES } from '@hex/rules';
import { paintOf } from './art';
import type { Snapshot } from './types';

export const CHAT_MAX = 200;
const DICE_TOTALS = Array.from({ length: GAME_RULES.diceSides * 2 - 1 }, (_, i) => i + 2);

export function Chat({ snapshot, send }: { snapshot: Snapshot; send: (command: object) => void }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const messages = snapshot.chat ?? [];
  // Only the list scrolls: opening the crew on a phone must not jump past the players.
  useEffect(() => { list.current?.scrollTo?.(0, list.current.scrollHeight); }, [messages.length]);
  const post = (value: string) => { if (value.trim()) send({ type: 'chat', text: value }); };
  return <div className="chat-panel">
    <strong className="chat-title">Chat</strong>
    <ol ref={list} className="chat-messages scroll" aria-label="Chat">{messages.map(message => {
      const seat = snapshot.seats.find(s => s.id === message.from);
      return <li key={message.id}>{seat && <span className="player-dot" style={{ background: paintOf(snapshot.seats, seat.id) }}/>}<b>{seat?.name ?? 'Player'}</b> {message.text}</li>;
    })}</ol>
    <form className="chat-form" onSubmit={event => { event.preventDefault(); post(text); setText(''); }}>
      <input aria-label="Chat message" maxLength={CHAT_MAX} value={text} placeholder="Say something"
        onChange={event => setText(event.target.value)}/>
      <button className="small-button" type="submit" disabled={!text.trim()}>Send</button>
    </form>
  </div>;
}

/** Roll histogram for the current game, counted by the server. */
export function DiceStats({ counts }: { counts: Record<number, number> }) {
  const peak = Math.max(1, ...DICE_TOTALS.map(total => counts[total] ?? 0));
  return <div className="dice-stats" aria-label="Dice roll statistics">
    <strong className="chat-title">Dice rolls</strong>
    <div className="dice-bars">{DICE_TOTALS.map(total => <div key={total} className="dice-bar">
      <span className="dice-bar-count">{counts[total] ?? 0}</span>
      <span className="dice-bar-fill" style={{ height: `${((counts[total] ?? 0) / peak) * 100}%` }}/>
      <span className="dice-bar-label">{total}</span>
    </div>)}</div>
  </div>;
}
