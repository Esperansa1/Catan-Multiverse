import { useEffect, useRef, useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import { SEAT_PAINT } from './art';
import { CHAT_MAX, QuickChat } from './Chat';
import type { ModuleContext } from './modules';
import type { SeaLayout } from './seaLayout';
import type { ChatMessage } from './types';

const SHOWN_MS = 8000;
/** Where letters must grow this much to stay readable, bubbles are wider than islets and would hide each other: only the newest shows. */
const CROWDED = 1.5;
/** Speech at scale 1: its size and letters in board units, and the least pixels its letters get on the screen. */
const BUBBLE = { width: 3.6, height: 3.5, letter: .24, minPixels: 13, left: -1.75, below: .98, above: -1.48, tail: -1.15 } as const;
/** Speech is written at this many pixels a board unit, then scaled to the board. */
const DRAWN = 100;

/** Where a seat's islet lies: the viewer's comes first, then the others in turn order. */
export function spotOf({ game, viewerId }: ModuleContext, layout: SeaLayout, seat: number) {
  const viewerSeat = Math.max(0, game.players.findIndex(player => player.id === viewerId));
  return layout.players[(seat - viewerSeat + game.players.length) % game.players.length]!;
}
type Spot = SeaLayout['players'][number];
/** Where a bubble goes: letters never too small to read, the whole of it on the table, and its tail at the house. */
function bubbleBox({ frame, scale, pixels }: SeaLayout, spot: Spot) {
  const size = scale * Math.max(1, BUBBLE.minPixels / (BUBBLE.letter * scale * pixels));
  const width = BUBBLE.width * size, height = BUBBLE.height * size;
  const x = Math.max(frame.x, Math.min(spot.x + BUBBLE.left * scale, frame.x + frame.width - width));
  return { x, y: spot.y + (spot.bubbleBelow ? BUBBLE.below * scale : BUBBLE.above * scale - height), size, tail: (spot.x + BUBBLE.tail * scale - x) / size * DRAWN };
}

/** The newest message of each player, each for its own few seconds. Messages from before the table opened stay quiet. */
function useSpoken(messages: readonly ChatMessage[]): ChatMessage[] {
  const latest = messages.at(-1)?.id ?? 0, heard = useRef(latest);
  const [spoken, setSpoken] = useState<ChatMessage[]>([]);
  useEffect(() => {
    const fresh = messages.filter(message => message.id > heard.current);
    if (!fresh.length) return;
    heard.current = latest;
    setSpoken(before => [...before, ...fresh]);
    window.setTimeout(() => setSpoken(before => before.filter(message => !fresh.includes(message))), SHOWN_MS);
  }, [latest]);
  return spoken;
}

/** The viewer's own speech bubble: what was said, and a line to write. */
function ChatBox({ ctx, send, close }: { ctx: ModuleContext; send: (command: object) => void; close: () => void }) {
  const [text, setText] = useState('');
  const { game, snapshot, viewerId } = ctx, plays = game.players.some(player => player.id === viewerId);
  const list = useRef<HTMLOListElement>(null);
  const latest = snapshot.chat.at(-1)?.id;
  useEffect(() => { list.current!.scrollTop = list.current!.scrollHeight; }, [latest]);
  return <form className="chat-box" onSubmit={event => { event.preventDefault(); if (text.trim()) send({ type: 'chat', text }); setText(''); }}
    onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); document.querySelector<SVGElement>('.islet-talk')?.focus(); } }}>
    <ol ref={list} className="chat-messages" aria-label="Chat">{snapshot.chat.map(message => { const seat = game.players.findIndex(player => player.id === message.from);
      return <li key={message.id}><b style={{ '--player-color': SEAT_PAINT[seat] } as object}>{game.players[seat]?.name ?? 'Player'}</b> {message.text}</li>; })}</ol>
    {!snapshot.chat.length && !plays && 'Nobody has said anything yet.'}
    {plays && <QuickChat say={phrase => { send({ type: 'chat', text: phrase }); close(); }}/>}
    {plays && <div className="chat-line"><input autoFocus aria-label="Chat message" maxLength={CHAT_MAX} value={text} placeholder="Say something" onChange={event => setText(event.target.value)}/>
      <button type="submit" aria-label="Send" disabled={!text.trim()}><SendHorizontal/></button></div>}
  </form>;
}

/** What players say, at their islets; a spectator, who may only read, has the chat at the bank. Over the board in HTML, not on it: Safari draws styled HTML inside an SVG in the wrong place. */
export function IsletBubbles({ ctx, layout, send, writing, close }: { ctx: ModuleContext; layout: SeaLayout; send: (command: object) => void; writing: boolean; close: () => void }) {
  const { game, snapshot, viewerId } = ctx, { frame, pixels } = layout;
  const spoken = useSpoken(snapshot.chat), crowded = bubbleBox(layout, layout.players[0]!).size > CROWDED * layout.scale;
  const says = new Map((crowded ? spoken.slice(-1) : spoken).map(message => [message.from, message.text]));
  const speakers: { id: string; spot: Spot }[] = game.players.map((player, seat) => ({ id: player.id, spot: spotOf(ctx, layout, seat) }));
  if (!speakers.some(({ id }) => id === viewerId)) speakers.push({ id: viewerId, spot: { ...layout.bank, bubbleBelow: false } });
  // The bubble being written in is on top.
  return <div className="islet-bubbles">{speakers.sort((a, b) => Number(a.id === viewerId) - Number(b.id === viewerId)).map(({ id, spot }) => {
    const writes = writing && id === viewerId, text = says.get(id);
    if (!text && !writes) return null;
    const { x, y, size, tail } = bubbleBox(layout, spot);
    const from = (at: number, start: number, length: number) => `calc(50% + ${(at - start - length / 2) * pixels}px)`; // the board is centred on the table
    return <div key={id} className={`bubble-room ${spot.bubbleBelow ? 'bubble-below' : ''}`} style={{ left: from(x, frame.x, frame.width), top: from(y, frame.y, frame.height),
      width: BUBBLE.width * DRAWN, height: BUBBLE.height * DRAWN, scale: size * pixels / DRAWN, '--tail': `${tail}px` } as object}>
      <div className="bubble" role={writes ? undefined : 'status'}>{writes ? <ChatBox ctx={ctx} send={send} close={close}/> : text}</div></div>;
  })}</div>;
}
