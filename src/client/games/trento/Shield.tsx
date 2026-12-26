import { useId } from 'react';

const SHAPE = 'M50 3C62 11 78 15 94 15V54C94 82 74 102 50 113 26 102 6 82 6 54V15C22 15 38 11 50 3Z';
const CRACKS = ['M50 3 44 24 55 36 47 52', 'M94 40 74 46 66 60 54 62', 'M22 98 34 80 30 66 47 52', 'M6 34 24 40 33 36'];

/** A player's shield: its points in the middle, emptying and cracking as they go. */
export function Shield({ points, max, color, out }: { points: number; max: number; color: string; out?: boolean }) {
  const id = useId();
  const k = Math.max(0, Math.min(1, points / max));
  const cracks = out ? 4 : k > 0.75 ? 0 : k > 0.5 ? 1 : k > 0.3 ? 2 : 3;
  return (
    <span className={'tr-shield' + (out ? ' is-out' : k <= 0.3 ? ' is-low' : '')} style={{ ['--c' as any]: color }}>
      <svg viewBox="0 0 100 116" aria-hidden>
        <defs>
          <clipPath id={id + 'a'}>
            <path d={SHAPE} />
          </clipPath>
          <linearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset=".45" stopColor="#d8ae3c" />
            <stop offset="1" stopColor="#8a5f14" />
          </linearGradient>
        </defs>
        <g clipPath={`url(#${id}a)`}>
          <rect width="100" height="116" className="tr-sh-back" />
          <g className="tr-sh-level" style={{ transform: `translateY(${(1 - k) * 110}px)` }}>
            <path d="M-60 6Q-35-2-10 6T40 6 90 6 140 6 190 6V130H-60Z" className="tr-sh-fill" />
          </g>
          <path d="M0 0H50V116H0Z" fill="#fff" opacity=".1" />
          {CRACKS.slice(0, cracks).map((d) => (
            <path key={d} d={d} className="tr-sh-crack" />
          ))}
        </g>
        <path d={SHAPE} fill="none" stroke={`url(#${id}b)`} strokeWidth="6" />
      </svg>
      <b>{out ? '✕' : points}</b>
    </span>
  );
}
