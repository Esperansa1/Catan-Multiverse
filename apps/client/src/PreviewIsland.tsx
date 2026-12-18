import { createBoard } from '@hex/rules';
import { Board } from './Board';

const MENU_PREVIEW = { mapId: 'beginner', seed: 1 } as const;
const MENU_BOARD = createBoard(MENU_PREVIEW.mapId, MENU_PREVIEW.seed);

export function PreviewIsland({ className = '' }: { className?: string }) {
  return <div className={`preview-island ${className}`} aria-hidden="true">
    <Board board={MENU_BOARD} players={[]} legal={{ settlements: [], roads: [], cities: [], robberHexes: [] }}
      mode={null} onVertex={() => {}} onEdge={() => {}} onHex={() => {}}/>
  </div>;
}
