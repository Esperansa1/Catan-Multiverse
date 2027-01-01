import { useEffect, useMemo } from 'react';
import { GAME_RULES, type Board } from '@hex/rules';
import { ChatBox, useSpoken } from './Bubbles';
import { COUNTDOWN_WARNINGS, Countdown, clockText, useSecondsLeft } from './Countdown';
import { AWARDS, IsletButton, onPress } from './IsletCard';
import { useUnread, type SeatedProps } from './Islets';
import { bankFacts, playerFacts, spotOf, supplyOf } from './isletFacts';
import { playerKinds, skinPiece } from './skins';
import type { Info } from './modules';
import { TableSpot, useTable3D } from './table3d';
import { CARD, bankSlots, speechSpot, talkSpot } from './tabletopPlaces';
import { AREA, seatingOf, spotIn, type Place } from './tabletopSeating';
import type { PlaceFacts } from './tabletopSeats';

/** How high the buttons over a place, a card pile, the Chat button and the Replace button reach. */
const HIGH = { place: .55, pile: .4, talk: .6, replace: .5 } as const;
/** Everything lies a little below the tiles, whose tops are at 0. */
const BOTTOM = -.1;
const Words = ({ label, value }: Pick<Info, 'label' | 'value'>) => <span className="sr-only" role="img" aria-label={`${label}${value === undefined ? '' : `: ${value}`}`}/>;

/** Tells the 3D table about the players' places and the bank, and lies over them with their buttons and words, like the islets of the flat board. */
export function TableSeats({ ctx, board, isHost, send, deadline, clockOffset, alert, writing, toggleWriting, rob, justDragged, upright }: SeatedProps & { board: Board; upright: boolean }) {
  const { game, snapshot, viewerId } = ctx, count = game.players.length, table = useTable3D();
  const seating = useMemo(() => seatingOf(board, count, upright), [board.hexes, board.frame, count, upright]);
  const seconds = useSecondsLeft(deadline, clockOffset), unread = useUnread(snapshot.chat, viewerId, writing);
  const says = new Map(useSpoken(snapshot.chat).map(message => [message.from, message.text]));
  const plays = game.players.some(player => player.id === viewerId), talk = snapshot.sandbox ? undefined : unread ? 'unread' : 'read';

  const places = game.players.map((player, seat) => ({ ...playerFacts(ctx, seat), seat, at: spotOf(ctx, seating.seats, seat), robbable: !!rob?.players.includes(player.id),
    replace: !player.connected && isHost ? snapshot.replacementSeat === player.id ? 'Seat open' : 'Replace' : undefined }));
  const bank = bankFacts(ctx), slots = bankSlots(bank.piles.length), pileOf = ({ icon, value = '' }: Info) => ({ icon, count: value });
  const shown = places.map(({ player, seat, points, current, awards, resources, developments, knights, roads, extra, robbable, replace, isSelf }): PlaceFacts => ({
    seat, name: player.name, points: points.value, current, offline: !player.connected, robbable, thief: skinPiece('robber', game.settings.skins.robber), looks: Object.fromEntries(playerKinds.map(kind => [kind, skinPiece(kind, player.skins[kind])])) as PlaceFacts['looks'], supply: supplyOf(game, player as Parameters<typeof supplyOf>[1]),
    resources: pileOf(resources), developments: developments[0] && pileOf(developments[0]), stats: [...knights, roads, ...extra].map(({ icon, value, tone, label }) => ({ icon, value, tone, label })), awards,
    clock: current && player.connected && seconds !== undefined ? { text: clockText(seconds), urgent: seconds <= COUNTDOWN_WARNINGS[0] } : undefined, replace, talk: isSelf ? talk : undefined, says: says.get(player.id) }));
  // In the order of the seats, which starts with the viewer.
  const ordered = seating.seats.map(at => shown[places.find(place => place.at === at)!.seat]!);
  useEffect(() => table?.setSeats({ places: ordered, bank: { piles: bank.piles.map(pileOf), goal: snapshot.sandbox ? undefined : game.targetScore, stats: bank.extra, talk: plays ? undefined : talk } }));

  const chat = (place: Place, area: { width: number; depth: number }) => talk && <TableSpot block={{ ...talkSpot(place, area), turn: 0, width: .8, depth: .3, bottom: BOTTOM, height: HIGH.talk }} className="table-seat">
    <button className="islet-talk" aria-label="Chat" title="Chat" aria-description={unread ? 'New messages' : undefined} aria-expanded={writing} onClick={() => { if (!justDragged.current) toggleWriting(); }} onKeyDown={onPress(toggleWriting)}/></TableSpot>;
  return <>
    <TableSpot block={{ ...seating.bank, ...AREA.bank, bottom: BOTTOM, height: HIGH.place }} className="table-seat islet-bank" data-bank="" role="group" aria-label="Bank">
      {!snapshot.sandbox && <span className="sr-only" role="img" aria-label={`First to ${game.targetScore} points wins`}/>}{bank.extra.map(info => <Words key={info.label} {...info}/>)}
      <IsletButton justDragged={justDragged} facts={bank.words}/></TableSpot>
    {bank.piles.map(({ data, label, value }, i) => <TableSpot key={label} block={{ ...spotIn(seating.bank, slots[i]!.x, slots[i]!.y), turn: 0, width: CARD.width, depth: CARD.height, bottom: BOTTOM, height: HIGH.pile }}
      className="table-seat" {...data} role="img" aria-label={`${value} ${label} in the bank`}/>)}
    {!plays && chat(seating.bank, AREA.bank)}
    {places.map(({ player, at, isSelf, current, robbable, awards, resources, developments, knights, roads, extra, points, words, label }) =>
      <TableSpot key={player.id} block={{ ...at, ...AREA.seat, bottom: BOTTOM, height: HIGH.place }} data-player-hand={player.id} role="group" aria-label={label}
        className={`table-seat islet ${current ? 'current' : ''} ${isSelf ? 'self' : ''} ${player.connected ? '' : 'offline'} ${robbable ? 'robbable' : ''}`}>
        <span className="sr-only" role="img" aria-label={`${points.value} victory points`}/>
        {awards.map(award => <span key={award} className="sr-only" role="img" aria-label={`${AWARDS[award]}, ${GAME_RULES.awardPoints} points`}/>)}
        {[resources, ...developments, ...knights, roads, ...extra].map(info => <Words key={info.label} {...info}/>)}
        {current && player.connected && deadline !== undefined && <span className="sr-only"><Countdown deadline={deadline} offset={clockOffset} label="Time left" alert={alert}/></span>}
        <IsletButton justDragged={justDragged} rob={robbable ? () => rob!.pick(player.id) : undefined} facts={words}/>
      </TableSpot>)}
    {places.map(({ player, at, replace }) => { const open = () => send({ type: 'replaceSeat', playerId: player.id }); return replace && <TableSpot key={player.id} block={{ x: at.x, y: at.y, turn: 0, width: 1.6, depth: .5, bottom: BOTTOM, height: HIGH.replace }} className="table-seat">
      <button aria-label={replace} title={`${replace}: ${player.name}`} onClick={() => { if (!justDragged.current) open(); }} onKeyDown={onPress(open)}/></TableSpot>; })}
    {places.map(({ player, at }) => says.has(player.id) && <TableSpot key={player.id} block={{ ...speechSpot(at), turn: 0, width: 2.4, depth: .3, bottom: BOTTOM, height: .8 }} className="table-seat table-speech" role="status">
      <span className="sr-only">{says.get(player.id)}</span></TableSpot>)}
    {plays && chat(seating.seats[0]!, AREA.seat)}
    {writing && <div className="bubble table-chat"><ChatBox ctx={ctx} send={send} close={toggleWriting}/></div>}
  </>;
}
