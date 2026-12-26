import { createBoard } from '@hex/rules';
import { Board, NO_LEGAL } from './Board';

const MENU_PREVIEW = { mapId: 'classic', seed: 1 } as const;
const MENU_BOARD = createBoard(MENU_PREVIEW.mapId, MENU_PREVIEW.seed);

export function PreviewIsland({ className = '' }: { className?: string }) {
  return <div className={`preview-island ${className}`} aria-hidden="true">
    <Board board={MENU_BOARD} players={[]} legal={NO_LEGAL}
      mode={null} onVertex={() => {}} onEdge={() => {}} onHex={() => {}}/>
  </div>;
}
