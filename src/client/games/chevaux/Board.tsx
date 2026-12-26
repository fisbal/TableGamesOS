import { lazy, Suspense } from 'react';
import type { BoardProps } from '../registry';
import cover from './cover.webp';
import '../../chevaux.css'; // here, not in RaceView: the cover is on the home page

const RaceView = lazy(() => import('./RaceView'));

export function ChevauxBoard(props: BoardProps) {
  return (
    <Suspense fallback={<div className="board3d-loading">🐎</div>}>
      <RaceView {...props} />
    </Suspense>
  );
}

/** Catalogue art: three of the game's own horses, drawn by scripts/make-race-cover.mjs. */
export function ChevauxCover() {
  return (
    <div className="cover-chevaux" aria-hidden>
      <img src={cover} alt="" width={640} height={340} />
    </div>
  );
}
