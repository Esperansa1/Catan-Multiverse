import { useEffect, useRef, useState } from 'react';
import { GAME_RULES } from '@hex/rules';
import { paintOf } from './art';
import type { Snapshot } from './types';

export const CHAT_MAX = 200;
/** Said with one click, for a phone or a busy turn. */
const PHRASES = ['Good luck!', 'Any trades?', 'Nice move!', 'Oh no!', 'Good game!'] as const;
export const QuickChat = ({ say }: { say: (text: string) => void }) => <div className="quick-chat" role="group" aria-label="Quick messages">
  {PHRASES.map(phrase => <button key={phrase} type="button" onClick={() => say(phrase)}>{phrase}</button>)}</div>;
const DICE_TOTALS = Array.from({ length: GAME_RULES.diceSides * 2 - 1 }, (_, i) => i + 2);
/** How often two fair dice give a total. */
const chance = (total: number) => (GAME_RULES.diceSides - Math.abs(total - GAME_RULES.diceSides - 1)) / GAME_RULES.diceSides ** 2;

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
    <QuickChat say={post}/>
    <form className="chat-form" onSubmit={event => { event.preventDefault(); post(text); setText(''); }}>
      <input aria-label="Chat message" maxLength={CHAT_MAX} value={text} placeholder="Say something"
        onChange={event => setText(event.target.value)}/>
      <button className="small-button" type="submit" disabled={!text.trim()}>Send</button>
    </form>
  </div>;
}

/** Roll histogram for the current game, counted by the server. */
export function DiceStats({ counts, fair = false }: { counts: Record<number, number>; /** Also mark what fair dice would have given by now. */ fair?: boolean }) {
  const rolls = DICE_TOTALS.reduce((sum, total) => sum + (counts[total] ?? 0), 0);
  const peak = Math.max(1, ...DICE_TOTALS.map(total => Math.max(counts[total] ?? 0, fair ? chance(total) * rolls : 0)));
  return <div className="dice-stats" aria-label="Dice roll statistics">
    <strong className="chat-title">Dice rolls</strong>
    <div className="dice-bars">{DICE_TOTALS.map(total => <div key={total} className="dice-bar">
      <span className="dice-bar-count">{counts[total] ?? 0}</span>
      <span className="dice-bar-space"><span className="dice-bar-fill" style={{ height: `${((counts[total] ?? 0) / peak) * 100}%` }}/>
        {fair && rolls > 0 && <span className="dice-bar-fair" style={{ bottom: `${(chance(total) * rolls / peak) * 100}%` }} title={`Fair dice: ${(chance(total) * rolls).toFixed(1)}`}/>}</span>
      <span className="dice-bar-label">{total}</span>
    </div>)}</div>
    {fair && <small className="dice-note">{rolls ? `${rolls} ${rolls === 1 ? 'roll' : 'rolls'}. The line marks what fair dice would give.` : 'No rolls yet.'}</small>}
  </div>;
}
