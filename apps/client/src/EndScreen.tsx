import { useEffect, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { pointsBreakdown, sumHand, summarizeGame, type GameRecord, type GameSummary } from '@hex/rules';
import { SEAT_PAINT, paintOf } from './art';
import { DiceStats } from './Chat';

const AWARD_NAMES = { longestRoad: 'the longest road', largestArmy: 'the largest army' } as const;
const CONFETTI = { pieces: 60, gold: '#ffd447' } as const;
/** Points-over-time chart size in SVG units. */
const CHART = { width: 480, height: 120, pad: 6 } as const;

interface Props {
  replayId: number; record?: GameRecord; requestReplay: (id: number) => void;
  /** The host may start a rematch from the latest finished game. */
  canRematch: boolean; rematch: () => void; watch: () => void; close: () => void;
  /** The game has just ended, so paper falls for its winner. */
  celebrate: boolean;
}

/** The results of a finished game, read from its record: points, where they came from, and how the game went. */
export function EndScreen({ replayId, record, requestReplay, canRematch, rematch, watch, close, celebrate }: Props) {
  const [summary, setSummary] = useState<GameSummary>();
  const [failure, setFailure] = useState('');
  useEffect(() => {
    setSummary(undefined);
    if (!record) { requestReplay(replayId); return; }
    // Replaying takes a moment on a long game; let the panel paint its loading line first.
    const timer = window.setTimeout(() => {
      try { setSummary(summarizeGame(record)); } catch (error) { setFailure(error instanceof Error ? error.message : 'Replay failed'); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [record, replayId]);

  const final = summary?.final;
  const name = (id?: string) => final?.players.find(p => p.id === id)?.name ?? 'Nobody';
  const ranked = final ? [...final.players].sort((a, b) => b.victoryPoints - a.victoryPoints) : [];
  return <>{celebrate && final?.winner && <Confetti paint={paintOf(final.players, final.winner)}/>}<div className="table-menu end-screen" role="dialog" aria-label="Game results">
    <button className="icon-button close-dialog" aria-label="Close results" onClick={close}><X/></button>
    <span className="section-kicker">Game over</span>
    <h2>{final ? `${name(final.winner)} wins` : 'Results'}</h2>
    {failure ? <p role="alert">This game's record could not be read: {failure}</p>
      : !final || !summary ? <p>Reading the game record…</p> : <>
        <p>{summary.turns} turns · first to {final.targetScore} points</p>
        <table className="end-scores">
          <thead><tr><th scope="col">Player</th><th scope="col">Points</th><th scope="col">From</th>
            <th scope="col" title="Cards received from dice rolls">Rolled</th><th scope="col" title="Cards in hand at the end">Held</th></tr></thead>
          <tbody>{ranked.map((p, place) => <tr key={p.id} data-player={p.id} style={{ '--place': place } as CSSProperties}>
            <th scope="row"><span className="player-dot" style={{ background: paintOf(final.players, p.id) }}/>{p.name}</th>
            <td className="end-points">{p.victoryPoints}</td>
            <td className="end-breakdown">{pointsBreakdown(final, p).map(line => `${line.label} ${line.points}`).join(' · ')}</td>
            <td>{summary.produced[p.id] ?? 0}</td>
            <td>{sumHand(p.hand)}</td>
          </tr>)}</tbody>
        </table>
        <section className="end-section" aria-label="Points over time">
          <h3>Points over time</h3>
          <PointsChart summary={summary}/>
        </section>
        <section className="end-section">
          <h3>Longest road and largest army</h3>
          {summary.awards.length ? <ul className="end-awards">{summary.awards.map((entry, index) => <li key={index}>
            Turn {entry.turn}: {entry.holder ? `${name(entry.holder)} takes ${AWARD_NAMES[entry.award]}` : `${AWARD_NAMES[entry.award]} is lost`}
          </li>)}</ul> : <p>Nobody held either award.</p>}
        </section>
        <section className="end-section"><DiceStats counts={summary.dice} fair/></section>
        <details className="end-log">
          <summary>Full game log ({final.log.length} entries)</summary>
          <ol>{final.log.map(entry => <li key={entry.id}>{entry.text}</li>)}</ol>
        </details>
      </>}
    <div className="end-actions">
      {canRematch && <button className="btn-primary" onClick={rematch}>Rematch</button>}
      <button className="btn-secondary" disabled={!summary} onClick={watch}>Watch the replay</button>
    </div>
  </div></>;
}

/** Scattered by a fixed rule, so that a new render moves nothing. */
const scatter = (i: number, step: number) => i * step % 1;
const Confetti = ({ paint }: { paint: string }) => <div className="confetti" aria-hidden>{Array.from({ length: CONFETTI.pieces }, (_, i) => <i key={i} style={{
  '--x': scatter(i, .618) * 100, '--slow': scatter(i, .377), '--late': scatter(i, .271), '--drift': scatter(i, .733) * 2 - 1,
  '--paint': i % 3 ? paint : CONFETTI.gold } as CSSProperties}/>)}</div>;

function PointsChart({ summary }: { summary: GameSummary }) {
  const { width, height, pad } = CHART;
  const lastTurn = Math.max(1, summary.points.at(-1)?.turn ?? 1);
  const top = Math.max(summary.final.targetScore, ...summary.points.flatMap(sample => Object.values(sample.points)));
  const x = (turn: number) => pad + (turn / lastTurn) * (width - 2 * pad);
  const y = (points: number) => height - pad - (points / top) * (height - 2 * pad);
  return <svg className="points-chart" viewBox={`0 0 ${width} ${height}`} role="img"
    aria-label={`Points per player over ${summary.turns} turns`}>
    <line className="points-target" x1={pad} x2={width - pad} y1={y(summary.final.targetScore)} y2={y(summary.final.targetScore)}/>
    {summary.final.players.map((p, seat) => <polyline key={p.id} pathLength={1} fill="none" stroke={SEAT_PAINT[seat]} strokeWidth={2}
      points={summary.points.map(sample => `${x(sample.turn)},${y(sample.points[p.id] ?? 0)}`).join(' ')}/>)}
  </svg>;
}
