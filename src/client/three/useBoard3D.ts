import { useEffect, useRef, useState } from 'react';
import { onLoss } from './loss';
import { Board3D, type BoardTheme, type PieceFactory } from './Board3D';

/** Mounts a Board3D inside the returned host element for the life of the component. */
export function useBoard3D(n: number, factory: PieceFactory, theme: BoardTheme, flipped: boolean) {
  const host = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<Board3D | null>(null);
  const [failed, setFailed] = useState(false);
  const [built, setBuilt] = useState(0);
  useEffect(() => {
    if (!host.current) return;
    let b: Board3D;
    try {
      b = new Board3D(host.current, n, factory, theme, flipped);
    } catch (e) {
      console.error('3D board unavailable', e);
      setFailed(true);
      return;
    }
    setBoard(b);
    const calm = onLoss(host.current.querySelector('canvas')!, () => setBuilt((k) => k + 1));
    return () => {
      calm();
      b.dispose();
      setBoard(null);
    };
    // the board is built once per size, and again if the phone took its graphics away; flipping is handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, built]);
  useEffect(() => board?.setFlipped(flipped), [board, flipped]);
  return { host, board, failed };
}
