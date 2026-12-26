import type { ReactNode } from 'react';
import { BoardImage, Piece } from './art';
import { Sand } from './Islets';
import { GAME_ART, PLAYER_PIECE_ASSETS, TERRAIN_ASSETS } from './constants';

/** The islets a player sails past before a game: the main menu's ports and the lobby's stops. */
export const IsletPicture = ({ current, children }: { current?: boolean; children: ReactNode }) =>
  <svg className="voyage-islet" viewBox="-2.15 -1.5 4.3 2.7" aria-hidden="true">
    {current && <ellipse className="islet-turn" cy=".08" rx="2.06" ry=".98"/>}<Sand rx={1.75} ry={.68}/>{children}</svg>;

export const Palm = ({ x, y, size }: { x: number; y: number; size: number }) =>
  <g transform={`translate(${x} ${y}) scale(${size})`} stroke="#2b1a0a" strokeWidth=".05" strokeLinejoin="round">
    <path d="M-.07 .1Q.06 -.5 -.02 -1L.1 -1Q.2 -.5 .12 .1Z" fill="#a0622a"/>
    <path d="M.04 -1Q-.3 -1.4 -.72 -1.02Q-.35 -1.12 .04 -1ZM.04 -1Q.35 -1.45 .8 -1.05Q.4 -1.14 .04 -1ZM.04 -1Q-.35 -1.05 -.55 -.6Q-.25 -.85 .04 -1ZM.04 -1Q.45 -1.02 .62 -.58Q.35 -.85 .04 -1ZM.04 -1Q0 -1.45 .25 -1.6Q.22 -1.3 .04 -1Z" fill="#2f9b3a"/>
  </g>;

const houses = PLAYER_PIECE_ASSETS;
/** What stands on each port of the main menu. */
export const PORT_PICTURES = {
  host: <><BoardImage href={houses[0].city} x={-.55} y={-.35} size={1.3}/><BoardImage href={houses[3].settlement} x={.6} y={-.2} size={.9}/>
    <BoardImage href={houses[1].settlement} x={1.15} y={.05} size={.75}/></>,
  join: <Piece name="ship_rising" seat="green" x={0} y={-.35} size={1.7}/>,
  sandbox: <><BoardImage href={TERRAIN_ASSETS.lumber!} x={-.6} y={-.35} size={1.1}/><BoardImage href={TERRAIN_ASSETS.brick!} x={.35} y={-.2} size={1.1}/></>,
  rules: <><BoardImage href={GAME_ART.book} x={-.4} y={-.45} size={1.1}/><Palm x={.9} y={.1} size={.85}/></>
};
