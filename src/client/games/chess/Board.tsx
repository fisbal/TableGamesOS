import { lazy, Suspense } from 'react';
import type { BoardProps } from '../registry';

// Three.js is only downloaded when a 3D table opens.
const Board3DView = lazy(() => import('./Board3DView'));

export function ChessBoard(props: BoardProps) {
  return (
    <Suspense fallback={<div className="board3d-loading">♞</div>}>
      <Board3DView {...props} />
    </Suspense>
  );
}

/** Catalogue art: a king and a knight on a slanted board. */
export function ChessCover() {
  return (
    <div className="cover-board cover-chess" aria-hidden>
      <div className="cover-squares" />
      <svg viewBox="0 0 120 90" className="cover-pieces">
        <defs>
          <linearGradient id="cvIvory" x1="0" x2="1">
            <stop offset="0" stopColor="#fff8e6" />
            <stop offset="1" stopColor="#d9c9a3" />
          </linearGradient>
          <linearGradient id="cvEbony" x1="0" x2="1">
            <stop offset="0" stopColor="#4a3a30" />
            <stop offset="1" stopColor="#15100c" />
          </linearGradient>
        </defs>
        {/* king */}
        <g transform="translate(34 6)">
          <rect x="11" y="0" width="4" height="12" rx="1" fill="#d8ae3c" />
          <rect x="7" y="3.5" width="12" height="4" rx="1" fill="#d8ae3c" />
          <path d="M5 16 Q13 10 21 16 L19 26 Q13 29 7 26 Z" fill="url(#cvIvory)" />
          <rect x="5" y="26" width="16" height="3" rx="1.5" fill="#d8ae3c" />
          <path d="M8 29 L18 29 L20 60 L6 60 Z" fill="url(#cvIvory)" />
          <path d="M1 60 h24 v5 q-12 4 -24 0 Z" fill="url(#cvIvory)" />
        </g>
        {/* knight */}
        <g transform="translate(64 26)">
          <path d="M6 44 L8 30 Q4 22 8 14 Q14 2 24 4 L28 0 L29 6 Q36 12 34 20 Q33 24 28 22 L22 20 Q24 28 30 34 L32 44 Z" fill="url(#cvEbony)" stroke="#d8ae3c" strokeWidth="0.8" />
          <circle cx="23" cy="10" r="1.4" fill="#d8ae3c" />
          <path d="M2 44 h34 v5 q-17 4 -34 0 Z" fill="url(#cvEbony)" stroke="#d8ae3c" strokeWidth="0.8" />
        </g>
      </svg>
    </div>
  );
}
