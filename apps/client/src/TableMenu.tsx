import { useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Copy, Volume2, VolumeX, X } from 'lucide-react';
import { DiceStats } from './Chat';
import { RULES_URL } from './constants';
import { SHORTCUTS } from './Dock';
import { playSound, seaEnabled, setSeaEnabled, setSoundVolume, soundVolume } from './sound';
import type { BuildMode, Snapshot, VisibleGame } from './types';

const inviteUrl = (id: string) => `${location.origin}?room=${id}`;

/** A panel that opens from the top bar. */
function Panel({ label, className = 'table-menu', close, children }: { label: string; className?: string; close: () => void; children: ReactNode }) {
  return <div className={className} role="dialog" aria-label={label}>
    <button className="icon-button close-dialog" aria-label={`Close ${label.toLowerCase()}`} onClick={close}><X/></button>
    {children}
  </div>;
}
const RulesLink = () => <a className="text-link" href={RULES_URL} target="_blank" rel="noreferrer">Read the rules<ArrowUpRight/></a>;

interface MenuProps {
  snapshot: Snapshot; game: VisibleGame; mapName?: string; audioOn: boolean; toggleAudio: () => void; close: () => void;
  send: (command: object) => void; leaveSandbox: () => void; showResults: (replayId: number) => void;
  /** Drop any open placement and switch the board to a mode. */
  startMode: (mode: BuildMode) => void;
}
export function TableMenu({ snapshot, game, mapName, audioOn, toggleAudio, close, send, leaveSandbox, showResults, startMode }: MenuProps) {
  const [volume, setVolume] = useState(soundVolume());
  const [sea, setSea] = useState(seaEnabled());
  const sandbox = (command: string, mode: BuildMode = null, options: object = {}) => { startMode(mode); send({ type: 'sandbox', command, ...options }); };
  return <Panel label="Table menu" close={close}>
    <span className="section-kicker">Table menu</span><h2>{mapName}</h2>
    <p>{snapshot.sandbox ? 'Explore builds, cards, trades, and maps at your own pace.' : `Room ${snapshot.roomId} · First to ${game.targetScore} points · Discard above ${game.settings.discardLimit} cards`}</p>
    <div className="sound-settings">
      <button className="btn-secondary sound-toggle" aria-pressed={!audioOn} onClick={toggleAudio}>
        {audioOn ? <Volume2/> : <VolumeX/>}{audioOn ? 'Sound on' : 'Muted'}</button>
      <label className="volume-field">Volume<input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)}
        disabled={!audioOn} aria-valuetext={`${Math.round(volume * 100)}%`}
        onChange={event => { const next = Number(event.target.value) / 100; setSoundVolume(next); setVolume(next); }}
        onPointerUp={() => playSound('cardLand')}/></label>
      <label className="sea-field"><input type="checkbox" checked={sea} disabled={!audioOn} onChange={event => { setSeaEnabled(event.target.checked); setSea(event.target.checked); }}/>Sea in the background</label>
    </div>
    {snapshot.sandbox ? <div className="sandbox-tools">
      <button className="btn-secondary" onClick={() => send({ type: 'sandbox', command: 'refill' })}>Refill resources</button>
      <button className="btn-secondary" onClick={() => sandbox('roll')}>Next roll</button>
      <button className="btn-secondary" onClick={() => { sandbox('robber', 'robber'); close(); }}>Move robber</button>
      <button className="btn-secondary" onClick={() => sandbox('reset')}>Reset table</button>
      <button className="btn-secondary" onClick={() => sandbox('reset', null, { newSeed: true })}>Shuffle map</button>
      <button className="btn-secondary sandbox-leave" onClick={leaveSandbox}>Leave sandbox</button>
    </div> : <button className="btn-secondary menu-action" onClick={() => navigator.clipboard.writeText(inviteUrl(snapshot.roomId))}>Copy invite link<Copy/></button>}
    {!!snapshot.replays?.length && <div className="past-games">
      <span className="section-kicker">Finished games</span>
      {[...snapshot.replays].reverse().map(entry => <button key={entry.id} className="btn-secondary menu-action"
        onClick={() => showResults(entry.id)}>{entry.winner} won · results</button>)}
    </div>}
    <RulesLink/>
  </Panel>;
}

export function GuidePanel({ close }: { close: () => void }) {
  return <Panel label="Guide" className="table-menu guide-panel" close={close}>
    <span className="section-kicker">Guide</span><h2>Keyboard shortcuts</h2>
    <dl className="shortcut-list">{SHORTCUTS.map(shortcut => <div key={shortcut.id}>
      <dt>{shortcut.keycaps.map(keycap => <kbd key={keycap}>{keycap}</kbd>)}</dt><dd>{shortcut.label}</dd>
    </div>)}</dl>
    <RulesLink/>
  </Panel>;
}

/** The dice chart. It also closes on a click anywhere else. */
export function DiceStatsPanel({ counts, close }: { counts: Record<number, number>; close: () => void }) {
  useEffect(() => {
    const dismissPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.dice-stats-panel, .dice-stats-toggle')) close();
    };
    document.addEventListener('pointerdown', dismissPointer);
    return () => document.removeEventListener('pointerdown', dismissPointer);
  }, []);
  return <Panel label="Dice rolls" className="table-menu dice-stats-panel" close={close}><DiceStats counts={counts}/></Panel>;
}
