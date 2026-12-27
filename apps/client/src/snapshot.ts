import type { Snapshot, VisibleGame } from './types';

/** A snapshot as the server sends it to a browser that asked for changes only: what is missing is as it was. */
export type SentSnapshot = Omit<Snapshot, 'maps' | 'expansions' | 'game'> & Partial<Pick<Snapshot, 'maps' | 'expansions'>> & {
  game?: Omit<VisibleGame, 'board'> & { board: Partial<VisibleGame['board']>; /** Set when `log` holds only the entries after this one. */ logAfter?: number };
};

/** Completes a snapshot with the one before it. Parts that did not change stay the same objects, so React can skip them. */
export function completeSnapshot({ game: sent, ...rest }: SentSnapshot, before?: Snapshot): Snapshot {
  const snapshot = { maps: before?.maps, expansions: before?.expansions, ...rest } as Snapshot;
  if (!sent) return snapshot;
  const { logAfter, ...game } = sent, was = before?.game;
  const board = { ...was?.board, ...game.board } as VisibleGame['board'];
  const sameBoard = was && (Object.keys(board) as (keyof typeof board)[]).every(part => board[part] === was.board[part]);
  return { ...snapshot, game: { ...game, board: sameBoard ? was.board : board,
    log: logAfter === undefined || !was ? game.log : game.log.length ? [...was.log, ...game.log] : was.log } };
}
