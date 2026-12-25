import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, ChevronRight, Hexagon, LogIn, Ship } from 'lucide-react';
import { GAME_RULES } from '@hex/rules';
import { COPY } from './constants';
import { PreviewIsland } from './PreviewIsland';
import { STORAGE } from './useRoom';
import type { ConnectionMode } from './types';

export type MenuPanel = 'home' | 'host' | 'join' | 'rules';
interface Props {
  name: string; setName: (value: string) => void;
  roomCode: string; setRoomCode: (value: string) => void;
  panel: MenuPanel; setPanel: (panel: MenuPanel) => void;
  error: string; clearError: () => void;
  connect: (mode: ConnectionMode) => void;
}

export function Menu({ name, setName, roomCode, setRoomCode, panel, setPanel, error, clearError, connect }: Props) {
  return <main className="menu-screen">
    <header className="menu-topline"><span>Private prototype</span><span>3–6 players, live online</span></header>
    <PreviewIsland className="menu-art"/>
    <section className="menu-content">
      <h1 className="wordmark">Hex Harbor</h1>
      <p className="menu-description">Roll for resources, trade with the table and build toward {GAME_RULES.targetScore} points on a hex island. Play with friends in a private room, or try the board alone.</p>
      {panel === 'home' ? <nav className="main-menu" aria-label="Main menu">
        <button className="menu-choice featured" onClick={() => setPanel('host')}>
          <span className="choice-icon"><Ship/></span><span className="choice-text"><strong>Host a game</strong><small>Open a private table and share the link</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => setPanel('join')}>
          <span className="choice-icon"><LogIn/></span><span className="choice-text"><strong>Join a game</strong><small>Enter an invite code</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => connect('sandbox')}>
          <span className="choice-icon"><Hexagon/></span><span className="choice-text"><strong>Sandbox</strong><small>Try builds, cards and trades on your own</small></span><ChevronRight/>
        </button>
        <button className="menu-choice" onClick={() => setPanel('rules')}>
          <span className="choice-icon"><BookOpen/></span><span className="choice-text"><strong>How to play</strong><small>Setup, turns and scoring</small></span><ChevronRight/>
        </button>
      </nav> : <section className="menu-subpanel">
        <button className="back-button" onClick={() => { setPanel('home'); clearError(); }}><ArrowLeft/>Main menu</button>
        {panel === 'rules' ? <>
          <h2>How to play</h2>
          <p>Place two settlements and roads, then take turns rolling, trading, and building. The first player to {GAME_RULES.targetScore} victory points wins.</p>
          <a className="btn-secondary menu-confirm" href="https://www.catan.com/sites/default/files/2021-06/catan_base_rules_2020_200707.pdf" target="_blank" rel="noreferrer">Read the full rules<ArrowUpRight/></a>
        </> : <>
          <h2>{panel === 'host' ? 'Host a game' : 'Join a game'}</h2>
          <label className="field">Your name<input value={name} onChange={event => setName(event.target.value)}
            maxLength={24} placeholder="Captain's name" autoFocus/></label>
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
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
    </section>
    <footer className="menu-footer"><span>Hex Harbor, a private prototype</span><span>Inspired by the tabletop game designed by Klaus Teuber</span></footer>
  </main>;
}
