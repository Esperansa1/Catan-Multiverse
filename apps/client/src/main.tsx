import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './seafarers';
import './ck';
import './tb';
import './ep';
import { Crash } from './Crash';
import { Lobby } from './Lobby';
import { Menu, type MenuPanel } from './Menu';
import { Table } from './Table';
import { STORAGE, useRoom } from './useRoom';
import type { ConnectionMode } from './types';
import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import './style.css';
import './board-fx.css';
import './table-fx.css';
import './islets.css';
import './game-log.css';
import './voyage.css';
import './motion.css';
import './tabletop.css';

const queryRoom = () => new URLSearchParams(location.search).get('room');

function App() {
  const { room, snapshot, error, reconnecting, setError, flights, clockOffset, send, act, leave, connect, records, requestReplay } = useRoom();
  const [name, setName] = useState(localStorage.getItem(STORAGE.name) || '');
  const [roomCode, setRoomCode] = useState(queryRoom() || '');
  const [panel, setPanel] = useState<MenuPanel>(queryRoom() ? 'join' : 'home');
  const game = snapshot?.game;

  useEffect(() => {
    if (!room) return;
    setRoomCode(room.roomId);
  }, [room]);

  const join = async (mode: ConnectionMode) => { await connect(mode, name, roomCode); };
  const goHome = () => { leave(); setPanel('home'); history.replaceState(null, '', location.pathname); };
  const lost = reconnecting && <div className="reconnecting" role="status">Connection lost. Taking your seat back…</div>;

  if (!room || !snapshot) return <Menu name={name} setName={setName} roomCode={roomCode} setRoomCode={setRoomCode}
    panel={panel} setPanel={setPanel} error={error} clearError={() => setError('')} connect={mode => void join(mode)}/>;
  if (!game && snapshot.spectator) return <main className="menu-screen voyage"><header className="menu-title">
    <h1 className="wordmark">OrCatan</h1><p>Watching room {snapshot.roomId}. The table appears here when the host starts the game.</p>
    <button className="btn-secondary" onClick={goHome}>Stop watching</button>
  </header>{lost}</main>;
  if (!game) return <><Lobby snapshot={snapshot} isHost={snapshot.hostId === snapshot.viewerId} error={error} send={send} leave={goHome}/>{lost}</>;
  return <><Table snapshot={snapshot} game={game} error={error} flights={flights} clockOffset={clockOffset}
    send={send} act={act} leave={goHome} records={records} requestReplay={requestReplay}/>{lost}</>;
}

createRoot(document.getElementById('root')!).render(<Crash><App/></Crash>);
