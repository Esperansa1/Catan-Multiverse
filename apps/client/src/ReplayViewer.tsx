import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import { playerView, replayInput, type GameRecord, type GameState } from '@hex/rules';
import { Board } from './Board';
import { clientModulesFor, type ModuleContext } from './modules';
import type { Snapshot, VisibleGame } from './types';

/** Most saved states: a jump replays at most `inputs / MAX_CHECKPOINTS` inputs from the nearest one. */
const MAX_CHECKPOINTS = 240;
const NO_LEGAL = { settlements: [], roads: [], cities: [], robberHexes: [] };
const ignore = () => undefined;

interface Props { record: GameRecord; snapshot: Snapshot; close: () => void }

/** Step through a finished game on the real board, from the deal to the last move. */
export function ReplayViewer({ record, snapshot, close }: Props) {
  const total = record.inputs.length;
  const every = Math.max(1, Math.ceil(total / MAX_CHECKPOINTS));
  const [checkpoints, setCheckpoints] = useState<GameState[]>();
  const [failure, setFailure] = useState('');
  const [index, setIndex] = useState(total);
  useEffect(() => {
    // One pass over the game, keeping every `every`-th state; deferred so the panel can paint first.
    const timer = window.setTimeout(() => {
      const saved: GameState[] = [record.initial];
      let s = record.initial;
      try {
        for (let i = 0; i < total; i++) {
          s = replayInput(record, s, i);
          if ((i + 1) % every === 0) saved.push(s);
        }
        setCheckpoints(saved);
      } catch (error) { setFailure(error instanceof Error ? error.message : 'Replay failed'); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [record, every, total]);

  const view = useMemo(() => {
    if (!checkpoints) return undefined;
    const from = Math.floor(index / every);
    let s = checkpoints[from]!;
    for (let i = from * every; i < index; i++) s = replayInput(record, s, i);
    return playerView(s, snapshot.viewerId) as unknown as VisibleGame;
  }, [checkpoints, index, every, record, snapshot.viewerId]);

  const ctx: ModuleContext | undefined = view && { snapshot: { ...snapshot, game: view }, game: view, viewerId: snapshot.viewerId,
    self: undefined, isTurn: false, act: ignore, mode: null, setMode: ignore, selection: null, setSelection: ignore };
  const status = view?.phase === 'finished' ? `${view.players.find(p => p.id === view.winner)?.name} wins`
    : view ? `${view.players[view.turn]?.name}'s turn` : failure ? `This replay could not be built: ${failure}` : 'Replaying the game…';
  const go = (next: number) => setIndex(Math.min(total, Math.max(0, next)));
  return <div className="replay-viewer" role="dialog" aria-label="Replay">
    <header className="replay-head">
      <span className="section-kicker">Replay</span>
      <strong className="replay-status">{status}</strong>
      <button className="icon-button" aria-label="Close replay" onClick={close}><X/></button>
    </header>
    <div className="replay-board">{view && ctx && <Board board={view.board} players={view.players} legal={NO_LEGAL} mode={null}
      viewerId={snapshot.viewerId} onVertex={ignore} onEdge={ignore} onHex={ignore}
      room={Math.max(0, ...clientModulesFor(view.expansions).map(module => module.boardRoom ?? 0))}
      tileArt={Object.assign({}, ...clientModulesFor(view.expansions).map(module => module.tileArt?.(ctx)))}
      layers={clientModulesFor(view.expansions).map(module => <g key={module.id}>{module.boardLayers?.(ctx)}</g>)}/>}</div>
    <p className="replay-event">{view?.lastEvent || ' '}</p>
    <div className="replay-controls">
      <button className="icon-button" aria-label="First step" disabled={!view || index === 0} onClick={() => go(0)}><ChevronsLeft/></button>
      <button className="icon-button" aria-label="Previous step" disabled={!view || index === 0} onClick={() => go(index - 1)}><ChevronLeft/></button>
      <input type="range" aria-label="Replay position" min={0} max={total} value={index} disabled={!view}
        onChange={event => go(Number(event.target.value))}/>
      <button className="icon-button" aria-label="Next step" disabled={!view || index === total} onClick={() => go(index + 1)}><ChevronRight/></button>
      <button className="icon-button" aria-label="Last step" disabled={!view || index === total} onClick={() => go(total)}><ChevronsRight/></button>
      <span className="replay-step">Step {index} of {total}</span>
    </div>
  </div>;
}
