import { lazy, Suspense } from 'react';
import type { BoardProps } from '../registry';

const Board3DView = lazy(() => import('./Board3DView'));

export function CheckersBoard(props: BoardProps) {
  return (
    <Suspense fallback={<div className="board3d-loading">⛀</div>}>
      <Board3DView {...props} />
    </Suspense>
  );
}

/** Catalogue art: a stack of draughts on a slanted board, one crowned. */
export function CheckersCover() {
  return (
    <div className="cover-board cover-dames" aria-hidden>
      <div className="cover-squares" />
      <div className="cover-discs">
        <i className="disc disc-w" style={{ ['--x' as any]: '-52px', ['--y' as any]: '14px' }} />
        <i className="disc disc-b" style={{ ['--x' as any]: '6px', ['--y' as any]: '-10px' }} />
        <i className="disc disc-b" style={{ ['--x' as any]: '6px', ['--y' as any]: '-20px' }} />
        <i className="crown" style={{ ['--x' as any]: '6px', ['--y' as any]: '-36px' }}>♛</i>
        <i className="disc disc-w" style={{ ['--x' as any]: '58px', ['--y' as any]: '16px' }} />
      </div>
    </div>
  );
}
