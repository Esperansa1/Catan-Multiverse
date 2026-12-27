import { BookOpen, ChartColumn, Flag, Maximize, Volume2, VolumeX } from 'lucide-react';
import { rollTotal } from '@hex/rules';
import { COPY, GAME_ART } from './constants';
import { withShortcut } from './Dock';
import type { Panel, Snapshot, VisibleGame } from './types';

interface Props {
  snapshot: Snapshot; game: VisibleGame; mapName?: string;
  audioOn: boolean; toggleAudio: () => void;
  panel: Panel | null; togglePanel: (panel: Panel) => void; unseenRolls: boolean;
  logOpen: boolean; toggleLog: () => void; unseenEvents: boolean;
}

/** The line above the board: the table's buttons, whose turn it is and what they may do. */
export function TopBar({ snapshot, game, mapName, audioOn, toggleAudio, panel, togglePanel, unseenRolls, logOpen, toggleLog, unseenEvents }: Props) {
  return <header className="hud-top">
    <button className="hud-menu" aria-label="Table menu" title={withShortcut('Table menu', 'menu')} onClick={() => togglePanel('menu')}>
      <img src={GAME_ART.settings} alt=""/>
    </button>
    <button className="hud-menu" aria-label="Guide" title={withShortcut('Guide', 'guide')} aria-expanded={panel === 'guide'} onClick={() => togglePanel('guide')}><BookOpen/></button>
    <button className="hud-menu" aria-label={audioOn ? 'Mute sound' : 'Unmute sound'} aria-pressed={!audioOn}
      title={withShortcut(audioOn ? 'Mute sound' : 'Unmute sound', 'mute')} onClick={toggleAudio}>{audioOn ? <Volume2/> : <VolumeX/>}</button>
    <button className="hud-menu" aria-label="Full screen" title="Full screen" onClick={() => document.fullscreenElement
      ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.()}><Maximize/></button>
    <button className="hud-menu dice-stats-toggle" aria-label="Dice rolls" title="Dice rolls" aria-expanded={panel === 'stats'}
      onClick={() => togglePanel('stats')}><ChartColumn/>{unseenRolls && <span className="hud-dot" aria-hidden/>}</button>
    <button className="hud-menu" aria-label="Game log" title={logOpen ? 'Hide the game log' : 'Show the game log'} aria-pressed={logOpen} aria-controls="game-log"
      onClick={toggleLog}><Flag/>{unseenEvents && <span className="hud-dot" aria-hidden/>}</button>
    <div className="hud-location"><small>{snapshot.sandbox ? 'SANDBOX MAP' : 'PLAYING ON'}</small><strong>{mapName}</strong></div>
    {snapshot.spectator && <div className="hud-watching" role="status">Watching</div>}
    <div className="hud-turn"><small>THE CURRENT TURN</small><strong>{game.phase === 'finished'
      ? `${game.players.find(player => player.id === game.winner)?.name} wins`
      : `${game.players[game.turn]?.name}'s turn`}</strong>
      {game.partnerOf !== undefined && game.phase !== 'finished' && <small className="paired-tag">Paired with {game.players[game.partnerOf]?.name}</small>}</div>
    <div className="hud-dice">{game.dice
      ? <><span>⚄</span> {game.dice[0]} + {game.dice[1]} = {rollTotal(game.dice)}</>
      : (COPY as Record<string, string>)[game.phase] ?? game.phase}</div>
  </header>;
}
