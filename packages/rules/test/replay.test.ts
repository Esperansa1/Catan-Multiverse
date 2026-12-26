import { describe, expect, it } from 'vitest';
import { GameRecorder, applyInput, createGame, playerView, replayFinal, seededRandom, summarizeGame } from '../src/index.js';
import { casesFor, people } from './helpers.js';
import { recordGame, testReplays } from './record.js';

const BASE = casesFor(3)[0]!;

describe('replay', { timeout: 60_000 }, () => {
  testReplays(casesFor(3));

  it('a finished game summarizes to its winner, its points and its rolls', () => {
    const { live, record } = recordGame(BASE, 9, 60_000); // over 200 turns, so the points are thinned
    expect(live.phase).toBe('finished');
    const summary = summarizeGame(record);
    expect(summary.final).toEqual(live);
    expect(summary.points.at(-1)!.points).toEqual(Object.fromEntries(live.players.map(p => [p.id, p.victoryPoints])));
    expect(summary.turns).toBeGreaterThan(200); expect(summary.points.length).toBeLessThanOrEqual(200);
    // Also the rolls a turn timer made.
    expect(Object.values(summary.dice).reduce((a, b) => a + b, 0)).toBe(live.log.filter(entry => / rolled \d+\.$/.test(entry.text)).length);
    expect(Object.keys(summary.dice).every(total => +total >= 2 && +total <= 12)).toBe(true);
    expect(summary.awards.every(entry => entry.turn <= summary.turns)).toBe(true);
  });

  it.each([5, 6])('a base game with %s players reaches a winner', players => {
    expect(recordGame(casesFor(players)[0]!, 1, 60_000).live.phase).toBe('finished');
  });

  it('fails loudly when a recorded draw does not fit', () => {
    const { record } = recordGame(BASE, 7, 300);
    const index = record.inputs.findIndex(input => input.kind === 'action' && input.action.type === 'roll');
    const tampered = structuredClone(record);
    (tampered.inputs[index] as { draws: number[] }).draws = [99, 99];
    expect(() => replayFinal(tampered)).toThrow(/Replay diverged/);
    (tampered.inputs[index] as { draws: number[] }).draws.push(0, 0, 0);
    expect(() => replayFinal(tampered)).toThrow(/Replay diverged/);
  });

  it('an input that throws is not recorded and leaves the game as it was', () => {
    const s = createGame(people(3), 'classic', 1);
    const recorder = new GameRecorder(s, seededRandom(1));
    expect(() => recorder.apply(s, { kind: 'action', actor: 'p1', action: { type: 'endTurn' }, now: 0 })).toThrow();
    expect(recorder.record.inputs).toEqual([]);
    expect(applyInput(s, { kind: 'restamp', now: 0 }, seededRandom(1)).players).toEqual(s.players);
  });

  it('a player view hides the record: no player can see draws or the deck', () => {
    const { live } = recordGame(BASE, 9, 200);
    const view = JSON.stringify(playerView(live, 'p0'));
    expect(view).not.toContain('"draws"');
    expect(view).not.toContain('"deck"');
  });
});
