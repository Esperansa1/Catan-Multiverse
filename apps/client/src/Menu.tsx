import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { GAME_RULES } from '@hex/rules';
import { COPY, NAME_MAX, RULES_URL } from './constants';
import { STORAGE } from './useRoom';
import { IsletPicture, PORT_PICTURES } from './voyage';
import type { ConnectionMode } from './types';

export type MenuPanel = 'home' | 'host' | 'join' | 'rules';
interface Props {
  name: string; setName: (value: string) => void;
  roomCode: string; setRoomCode: (value: string) => void;
  panel: MenuPanel; setPanel: (panel: MenuPanel) => void;
  error: string; clearError: () => void;
  connect: (mode: ConnectionMode) => void;
}
const PORTS = [
  { id: 'host', title: 'Host a game', detail: 'Open a private table' },
  { id: 'join', title: 'Join a game', detail: 'Enter an invite code' },
  { id: 'sandbox', title: 'Sandbox', detail: 'Try the board alone' },
  { id: 'rules', title: 'How to play', detail: 'Setup, turns and scoring' }
] as const;

export function Menu({ name, setName, roomCode, setRoomCode, panel, setPanel, error, clearError, connect }: Props) {
  const problem = error && <p className="error" role="alert">{error}</p>;
  return <main className="menu-screen voyage">
    <header className="menu-title"><h1 className="wordmark">Catan World</h1>{panel === 'home' && <p>Pick a port to sail to.</p>}</header>
    {panel === 'home' ? <>
      {problem}
      <nav className="ports" aria-label="Main menu">
        <svg className="voyage-line" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path d="M125 200C230 420 280 380 375 300S520 70 625 90S760 260 875 160"/></svg>
        {PORTS.map(port => <button key={port.id} className="port" onClick={() => port.id === 'sandbox' ? connect('sandbox') : setPanel(port.id)}>
          <IsletPicture>{PORT_PICTURES[port.id]}</IsletPicture>
          <span className="voyage-sign"><strong>{port.title}</strong><small>{port.detail}</small></span>
        </button>)}
      </nav>
    </> : <div className="menu-port">
      <section className="menu-subpanel paper">
        <button className="back-button" onClick={() => { setPanel('home'); clearError(); }}><ArrowLeft/>Main menu</button>
        {panel === 'rules' ? <>
          <h2>How to play</h2>
          <p>Place two settlements and roads, then take turns rolling, trading, and building. The first player to {GAME_RULES.targetScore} victory points wins.</p>
          <a className="btn-secondary menu-confirm" href={RULES_URL} target="_blank" rel="noreferrer">Read the full rules<ArrowUpRight/></a>
        </> : <>
          <h2>{panel === 'host' ? 'Host a game' : 'Join a game'}</h2>
          <label className="field">Your name<input value={name} onChange={event => setName(event.target.value)}
            maxLength={NAME_MAX} placeholder="Captain's name" autoFocus/></label>
          {panel === 'join' && <label className="field">Room code<input value={roomCode}
            onChange={event => setRoomCode(event.target.value)}
            placeholder="Paste an invite code"/></label>}
          <button className="btn-primary menu-confirm" disabled={panel === 'join' && !roomCode.trim()}
            onClick={() => connect(panel === 'host' ? 'create' : 'join')}>
            {panel === 'host' ? COPY.create : COPY.join}<ArrowRight/>
          </button>
          {panel === 'join' && roomCode.trim() && localStorage.getItem(STORAGE.token(roomCode.trim())) &&
            <button className="btn-secondary reconnect-button" onClick={() => connect('reconnect')}>
              Reconnect to my saved seat
            </button>}
          {panel === 'join' && <button className="btn-secondary reconnect-button" disabled={!roomCode.trim()}
            onClick={() => connect('watch')}>Watch without a seat</button>}
        </>}
        {problem}
      </section>
      <IsletPicture>{PORT_PICTURES[panel]}</IsletPicture>
    </div>}
    <footer className="menu-footer"><span>Catan World, a private prototype</span><span>Inspired by the tabletop game designed by Klaus Teuber</span></footer>
  </main>;
}
