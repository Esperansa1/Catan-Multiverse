import { useState, type ReactNode } from 'react';
import { sumHand } from '@hex/rules';
import { BoardImage, SEAT_PAINT } from './art';
import { GAME_ART, PLAYER_PIECE_ASSETS, bankLabel, cardAsset, cardLabel } from './constants';
import { spotOf } from './Bubbles';
import { Countdown } from './Countdown';
import { Flag, IsletButton, Medal, onPress, type Award } from './IsletCard';
import { clientModulesFor, type Info, type ModuleContext } from './modules';
import type { SeaLayout } from './seaLayout';
import type { SelfPlayer } from './types';

interface Props {
  ctx: ModuleContext; layout: SeaLayout; isHost: boolean; send: (command: object) => void;
  /** Soonest turn or decision deadline; shown on the current player's islet. `alert` beeps for this viewer. */
  deadline?: number; clockOffset: number; alert: boolean;
  /** Whether the viewer's chat box is open, and the toggle for it. */
  writing: boolean; toggleWriting: () => void;
  /** While the viewer chooses whom to rob: the players that can be robbed, and the choice. */
  rob?: { players: readonly string[]; pick: (id: string) => void };
  /** True until the click that ends a drag of the board has passed. */
  justDragged: { current: boolean };
}

/** Sizes on an islet at scale 1, in board units. */
const SIGN = { x: -1.62, y: .42, width: 3.24, height: .46, name: .27, smallName: .19, letter: .55, nameRoom: 1.6 } as const;
const INFO = { y: 1.17, height: .38, icon: .32, text: .22, room: 3.1, gap: .8 } as const;
const CARD = { ratio: 1.4, badge: .24 } as const;
const BANK = { room: 3.8, gap: .52, card: .5, badge: .19 } as const;
/** The button over an islet, down to its last sign. */
const BUTTON = { height: 2.43, withInfo: 2.88 } as const;
/** Medals hang left of the pole, one below the other. */
const MEDAL = { x: -.655, y: -1.18, gap: .53 } as const;

export const playerInfo = (ctx: ModuleContext, id: string): Info[] => clientModulesFor(ctx.game.expansions).flatMap(module => module.playerInfo?.(ctx, id) ?? []);
const bankInfo = (ctx: ModuleContext): Info[] => clientModulesFor(ctx.game.expansions).flatMap(module => module.bankInfo?.(ctx) ?? []);

/** HTML on the board: laid out at 100 pixels a unit, because browsers will not draw text smaller than a pixel. Plain boxes only: Safari misplaces whatever is positioned, animated or scrolls in here. */
const Html = ({ x, y, width, height, children }: { x: number; y: number; width: number; height: number; children: ReactNode }) =>
  <g transform={`translate(${x} ${y}) scale(.01)`}><foreignObject width={width * 100} height={height * 100} className="islet-html">{children}</foreignObject></g>;
function Badge({ value, x, y, size }: { value: string | number; x: number; y: number; size: number }) {
  const width = size * (.75 + .55 * String(value).length);
  return <g transform={`translate(${x} ${y})`}><rect className="islet-badge" x={-width / 2} y={-size * .62} width={width} height={size * 1.24} rx={size * .28}/>
    <text className="islet-count" y={size * .35} fontSize={size} textAnchor="middle">{value}</text></g>;
}
/** `middle` puts the count over the middle of the card, for cards that stand edge to edge. */
function Card({ icon, value = '', label, x, y, width, badge = CARD.badge, middle, ...data }: Info & { x: number; y: number; width: number; badge?: number; middle?: boolean }) {
  return <g role="img" aria-label={`${value} ${label}`} {...data}><BoardImage href={icon} x={x} y={y} size={width * CARD.ratio}/>
    <Badge value={value} x={middle ? x : x + width * .36} y={y - width * .6} size={badge}/></g>;
}
function Stat({ icon, value, label, x, y, size, text, tone }: Info & { x: number; y: number; size: number; text: number }) {
  return <g role="img" aria-label={`${label}${value === undefined ? '' : `: ${value}`}`} className={tone && `islet-${tone}`}>
    <BoardImage href={icon} x={x} y={y} size={size}/>{value !== undefined && <text x={x + size * .62} y={y + text * .36} fontSize={text}>{value}</text>}</g>;
}
const Sign = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
  <><rect className="islet-sign-edge" x={x} y={y + .06} width={width} height={height} rx=".09"/><rect className="islet-sign" x={x} y={y} width={width} height={height} rx=".09"/></>;
/** What an expansion adds, on a small sign of its own. */
function InfoSign({ info }: { info: Info[] }) {
  if (!info.length) return null;
  const gap = Math.min(INFO.gap, INFO.room / info.length), width = gap * info.length + .14;
  return <g className="islet-info"><Sign x={-width / 2} y={INFO.y - INFO.height / 2} width={width} height={INFO.height}/>
    {info.map((entry, i) => <Stat key={entry.label} {...entry} x={-width / 2 + .24 + i * gap} y={INFO.y} size={INFO.icon} text={INFO.text}/>)}</g>;
}
export const Sand = ({ rx, ry }: { rx: number; ry: number }) => <>
  <ellipse cy=".1" rx={rx + .34} ry={ry + .26} fill="#2f9cc4" opacity=".55"/><ellipse cy=".07" rx={rx + .14} ry={ry + .11} fill="#8fd3e6" opacity=".6"/>
  <ellipse cy=".09" rx={rx} ry={ry} fill="#b98d4c"/><ellipse rx={rx} ry={ry} fill="#ecd394"/></>;

/** A long name shrinks its letters no further than reads well, then ends in dots. */
function signName(name: string, you: boolean) {
  const most = Math.floor(SIGN.nameRoom / (SIGN.smallName * SIGN.letter));
  const full = you && name.length + 6 <= most ? `${name} (you)` : name;
  const text = full.length > most ? `${full.slice(0, most - 1)}…` : full;
  return { text, size: Math.min(SIGN.name, SIGN.nameRoom / (text.length * SIGN.letter)) };
}
/** Each player's home islet and the bank's, lying in the sea around the island. */
export function Islets({ ctx, layout, isHost, send, deadline, clockOffset, alert, writing, toggleWriting, rob, justDragged }: Props) {
  const { game, snapshot, viewerId } = ctx;
  const noDevelopment = clientModulesFor(game.expansions).some(module => module.noDevelopment);
  const bank = [...game.cardTypes.map(({ id }) => ({ icon: cardAsset(id), value: bankLabel(game, id), label: cardLabel(id), data: { 'data-bank-resource': id } })),
    ...noDevelopment ? [] : [{ icon: GAME_ART.developmentBack, value: game.developmentRemaining, label: 'Development cards', data: { 'data-bank-development': '' } }]];
  const bankExtra = bankInfo(ctx);
  const bankGap = Math.min(BANK.gap, BANK.room / bank.length), bankCard = Math.min(BANK.card, bankGap * .9);
  const at = ({ x, y }: { x: number; y: number }) => `translate(${x} ${y}) scale(${layout.scale})`;

  const latestChat = snapshot.chat.at(-1), [chatSeen, setChatSeen] = useState(latestChat?.id ?? 0);
  if (writing && latestChat && chatSeen !== latestChat.id) setChatSeen(latestChat.id);
  const unread = !!latestChat && latestChat.id > chatSeen && latestChat.from !== viewerId;
  const talk = !snapshot.sandbox && <g className="islet-talk" role="button" tabIndex={0} aria-label="Chat" aria-description={unread ? 'New messages' : undefined} aria-expanded={writing}
    onClick={() => { if (!justDragged.current) toggleWriting(); }} onKeyDown={onPress(toggleWriting)}>
    <title>Chat</title><rect x="-1.75" y="-1.2" width="1.3" height="1.5" fill="transparent"/>
    <path d="M-1.62 -1.22H-1.02A.1 .1 0 0 1 -.92 -1.12V-.92A.1 .1 0 0 1 -1.02 -.82H-1.2L-1.3 -.68L-1.38 -.82H-1.62A.1 .1 0 0 1 -1.72 -.92V-1.12A.1 .1 0 0 1 -1.62 -1.22Z"/>
    {[-1.5, -1.32, -1.14].map(x => <circle key={x} cx={x} cy="-1.02" r=".045"/>)}
    {unread && <circle className="islet-unread" cx="-.93" cy="-1.21" r=".1"/>}</g>;

  const islets = game.players.map((player, seat) => {
    const isSelf = player.id === viewerId, current = seat === game.turn;
    const spot = spotOf(ctx, layout, seat);
    const awards = ([['road', game.longestRoad], ['army', game.largestArmy]] as const).filter(([, holder]) => holder === player.id).map(([award]): Award => award);
    const resources: Info = { icon: GAME_ART.resourceBack, value: isSelf ? sumHand((player as SelfPlayer).hand) : player.resourceCount ?? 0, label: 'resource cards' };
    const developments: Info[] = noDevelopment ? [] : [{ icon: GAME_ART.developmentBack, value: isSelf ? (player as SelfPlayer).development.length : player.developmentCount ?? 0, label: 'development cards' }];
    const knights: Info[] = noDevelopment ? [] : [{ icon: awards.includes('army') ? GAME_ART.largestArmyHeld : GAME_ART.largestArmy, value: player.playedKnights, label: 'Knights played' }];
    const roads: Info = { icon: awards.includes('road') ? GAME_ART.longestRoadHeld : GAME_ART.longestRoad, value: game.roadLengths?.[player.id] ?? 0, label: 'Connected roads' };
    const extra = playerInfo(ctx, player.id), points = { value: player.victoryPoints, paint: SEAT_PAINT[seat]! };
    const robbable = !!rob?.players.includes(player.id), replaceable = !player.connected && isHost;
    const replace = () => send({ type: 'replaceSeat', playerId: player.id });
    const sign = signName(player.name, isSelf);
    return <g key={player.id} className={`islet ${current ? 'current' : ''} ${isSelf ? 'self' : ''} ${player.connected ? '' : 'offline'} ${robbable ? 'robbable' : ''}`} transform={at(spot)}
        data-player-hand={player.id} role="group" aria-label={`${player.name}${isSelf ? ' (you)' : ''}${current ? ', taking a turn' : ''}${player.connected ? '' : ', offline'}`}>
        {current && <ellipse className="islet-turn" cy=".08" rx="2.06" ry=".98"/>}
        <Sand rx={1.75} ry={.68}/>
        {robbable && <ellipse className="islet-rob" cy=".08" rx="2.06" ry=".98"/>}
        <g className="islet-home"><path className="islet-pole" d="M-.36 .1V-1.42"/>
          <Flag {...points}/>
          <BoardImage href={PLAYER_PIECE_ASSETS[seat]!.city} x={-1} y={-.3} size={1.05}/></g>
        {awards.map((award, i) => <g key={award} transform={`translate(${MEDAL.x} ${MEDAL.y + i * MEDAL.gap})`}><Medal award={award}/></g>)}
        {[resources, ...developments].map((card, i) => <Card key={card.label} {...card} x={.42 + i * .68} y={-.2} width={.5}/>)}
        <Sign x={SIGN.x} y={SIGN.y} width={SIGN.width} height={SIGN.height}/>
        <text className="islet-name" x={SIGN.x + .14} y={SIGN.y + .32} fontSize={sign.size}>{sign.text}</text>
        {!replaceable && [...knights, roads].map((stat, i, all) => <Stat key={stat.label} {...stat} x={i === all.length - 1 ? 1.1 : .42} y={.65} size={.34} text={.25}/>)}
        <InfoSign info={extra}/>
        {!player.connected && <text className="islet-offline" x="1.45" y="-.74" fontSize=".23" textAnchor="end">Offline</text>}
        {current && player.connected && deadline !== undefined && <Html x={.62} y={-1.2} width={1.06} height={.46}><div className="islet-timer"><img src={GAME_ART.hourglass} alt=""/>
          <Countdown deadline={deadline} offset={clockOffset} label="Time left" alert={alert}/></div></Html>}
        {robbable && <BoardImage href={GAME_ART.robber} x={1} y={-1} size={.72}/>}
        <IsletButton justDragged={justDragged} height={extra.length ? BUTTON.withInfo : BUTTON.height} rob={robbable ? () => rob!.pick(player.id) : undefined}
          facts={{ title: player.name, points, line: snapshot.sandbox ? `${player.victoryPoints} victory points` : `${player.victoryPoints} of ${game.targetScore} victory points`, awards, info: [resources, ...developments, ...knights, roads, ...extra] }}/>
        {replaceable && <g className="islet-replace" role="button" tabIndex={0} onClick={() => { if (!justDragged.current) replace(); }} onKeyDown={onPress(replace)}>
          <rect x=".16" y=".2" width="1.6" height=".95" fill="transparent"/>{/* a finger needs more than the sign's height */}<Sign x={.3} y={.45} width={1.28} height={.4}/>
          <text x=".94" y=".73" fontSize=".24" textAnchor="middle">{snapshot.replacementSeat === player.id ? 'Seat open' : 'Replace'}</text></g>}
        {isSelf && talk}
      </g>;
  });
  return <g className={`islets ${rob ? 'robbing' : ''}`}>
    <g className="islet-bank" transform={at(layout.bank)} data-bank role="group" aria-label="Bank">
      <Sand rx={1.95} ry={.8}/><BoardImage href={GAME_ART.bank} x={0} y={-.62} size={1.35}/>
      {!snapshot.sandbox && <g role="img" aria-label={`First to ${game.targetScore} points wins`}><path className="islet-pole" d="M-1.62 -.3V.02M-.96 -.3V.02"/><Sign x={-1.85} y={-1.02} width={1.12} height={.8}/>
        <text x="-1.29" y="-.76" fontSize=".22" textAnchor="middle">First to</text><text x="-1.29" y="-.32" fontSize=".46" textAnchor="middle">{game.targetScore}</text></g>}
      {bank.map(({ data, ...card }, i) => <Card key={card.label} {...card} {...data} label={`${card.label} in the bank`} x={(i - (bank.length - 1) / 2) * bankGap} y={.3} width={bankCard} badge={BANK.badge} middle/>)}
      <InfoSign info={bankExtra}/>
      <IsletButton justDragged={justDragged} height={bankExtra.length ? BUTTON.withInfo : BUTTON.height}
        facts={{ title: 'the bank', line: snapshot.sandbox ? 'What is left to take' : `First to ${game.targetScore} points wins`, awards: [], info: [...bank, ...bankExtra] }}/>
      {!game.players.some(player => player.id === viewerId) && <g transform="translate(2.75 .2)">{talk}</g>}
    </g>
    {islets}
  </g>;
}
