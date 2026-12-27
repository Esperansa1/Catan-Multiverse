import { createContext, useContext, useEffect, useRef, type HTMLAttributes } from 'react';
import type { Block, Table3D } from './tabletopScene';

/** The 3D table, for everything drawn inside `Tabletop`; nothing on the flat board and until its code has loaded. */
export const TableContext = createContext<Table3D | undefined>(undefined);
export const useTable3D = () => useContext(TableContext);

/**
 * An unseen element that stays over a block of the 3D table, however the table is turned. What three.js draws there gets its clicks, its
 * words for screen readers and its `data-` marks from this: put a button in it, or `role="img"` and a label on it.
 */
export function TableSpot({ block, ...rest }: { block: Block } & HTMLAttributes<HTMLDivElement>) {
  const table = useTable3D(), element = useRef<HTMLDivElement>(null);
  useEffect(() => table?.follow(element.current!, block), [table, JSON.stringify(block)]);
  return <div ref={element} {...rest} className={`table-spot ${rest.className ?? ''}`}/>;
}
