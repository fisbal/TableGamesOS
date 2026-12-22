import { memo } from 'react';
import { GLYPHS } from './glyphs';
import { kindOf } from '../../../games/mahjong/logic';
import { useI18n } from '../../i18n';

/* Tile faces, all drawn here, in a 60 × 80 box. */
const BLUE = '#1f5f9e';
const GREEN = '#1c7a4d';
const RED = '#bf3126';
const INK = '#26324a';

const SPOTS: Record<number, [number, number][]> = {
  1: [[30, 42]],
  2: [[30, 25], [30, 59]],
  3: [[15, 22], [30, 42], [45, 62]],
  4: [[18, 25], [42, 25], [18, 59], [42, 59]],
  5: [[16, 23], [44, 23], [30, 42], [16, 61], [44, 61]],
  6: [[18, 21], [42, 21], [18, 42], [42, 42], [18, 63], [42, 63]],
  7: [[14, 17], [30, 24], [46, 31], [18, 48], [42, 48], [18, 66], [42, 66]],
  8: [[18, 16], [42, 16], [18, 33], [42, 33], [18, 50], [42, 50], [18, 67], [42, 67]],
  9: [[13, 20], [30, 20], [47, 20], [13, 42], [30, 42], [47, 42], [13, 64], [30, 64], [47, 64]],
};
const Ring = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={c} />
    <circle cx={x} cy={y} r={r * 0.68} fill="none" stroke="#fdf6e3" strokeWidth={r * 0.16} />
    <circle cx={x} cy={y} r={r * 0.24} fill="#fdf6e3" />
  </g>
);
const Cane = ({ x, y, h, c }: { x: number; y: number; h: number; c: string }) => (
  <g fill={c}>
    <rect x={x - 3.6} y={y - h / 2} width="7.2" height={h / 2 - 0.6} rx="3" />
    <rect x={x - 3.6} y={y + 0.6} width="7.2" height={h / 2 - 0.6} rx="3" />
    <rect x={x - 4.8} y={y - 1.4} width="9.6" height="2.8" rx="1.4" />
    <rect x={x - 1.4} y={y - h / 2 + 2.4} width="1.6" height={h - 5} rx=".8" fill="#fff" opacity=".45" />
  </g>
);
const CANES: Record<number, [number, number][]> = { ...SPOTS, 2: [[30, 24], [30, 60]], 3: [[30, 24], [17, 60], [43, 60]], 7: [[30, 17], [13, 42], [30, 42], [47, 42], [13, 66], [30, 66], [47, 66]], 8: [[12, 24], [24, 24], [36, 24], [48, 24], [12, 60], [24, 60], [36, 60], [48, 60]] };

function Circles({ n }: { n: number }) {
  if (n === 1)
    return (
      <g>
        <circle cx="30" cy="42" r="22" fill={GREEN} />
        <circle cx="30" cy="42" r="18.5" fill="#fdf6e3" />
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse key={i} cx="30" cy="30" rx="3" ry="6.5" fill={i % 2 ? RED : BLUE} transform={`rotate(${i * 30} 30 42)`} />
        ))}
        <circle cx="30" cy="42" r="6" fill={RED} />
        <circle cx="30" cy="42" r="2.4" fill="#fdf6e3" />
      </g>
    );
  const r = n === 2 ? 13 : n <= 4 ? 11 : n <= 6 ? 9.6 : n === 9 ? 7.6 : 7.8;
  const tone = (i: number) => (n === 5 && i === 2) || (n === 3 && i === 1) || (n === 9 && i > 2 && i < 6) || (n === 6 && i > 1) || (n === 7 && i > 2) ? RED : n === 7 || n === 6 || i % 2 ? GREEN : BLUE;
  return <>{SPOTS[n].map(([x, y], i) => <Ring key={i} x={x} y={y} r={r} c={tone(i)} />)}</>;
}
function Bamboo({ n }: { n: number }) {
  if (n === 1)
    // one tall cane with its leaves
    return (
      <g>
        {[62, 44, 26].map((y, i) => (
          <g key={y}>
            <rect x="26" y={y - 8} width="8" height="17" rx="2.5" fill={GREEN} />
            <rect x="28" y={y - 6} width="1.8" height="13" rx=".9" fill="#fff" opacity=".45" />
            <rect x="24.5" y={y + 8} width="11" height="2.6" rx="1.3" fill={i === 1 ? RED : '#125a37'} />
          </g>
        ))}
        {[[34, 50, 35], [26, 38, 205], [34, 30, -25], [28, 18, 235], [32, 17, -60]].map(([x, y, a], i) => (
          <path key={i} d="M0 0C5-6 14-7 20 0 14 4 5 5 0 0z" fill={i % 2 ? '#2f9a63' : GREEN} transform={`translate(${x} ${y}) rotate(${a})`} />
        ))}
      </g>
    );
  const h = n <= 3 || n === 4 || n === 8 ? 30 : n === 7 || n === 9 || n === 6 || n === 5 ? 20 : 20;
  const red = (i: number) => (n === 5 && i === 2) || (n === 7 && i === 0) || (n === 9 && (i === 1 || i === 4 || i === 7)) || (n === 3 && i === 0);
  return <>{CANES[n].map(([x, y], i) => <Cane key={i} x={x} y={y} h={h} c={red(i) ? RED : i % 2 && n > 3 ? BLUE : GREEN} />)}</>;
}
const Glyph = ({ ch, x, y, s, c }: { ch: string; x: number; y: number; s: number; c: string }) => <path d={GLYPHS[ch]} fill={c} transform={`translate(${x} ${y}) scale(${s / 100})`} />;

/** Four flowers: plum, orchid, sunflower, bamboo-green lotus. */
function Flower({ v }: { v: number }) {
  const [petal, heart, n, rx, ry] = ([['#d6457a', '#f6d76a', 5, 8, 9.5], ['#8a4fb5', '#f3e3a0', 6, 5.4, 12], ['#e0982a', '#7a4a17', 12, 3.8, 12], ['#e8707a', '#f7e08c', 8, 5.4, 12.5]] as const)[v];
  return (
    <g>
      <path d="M30 50C29 62 27 68 22 74M30 60c4-7 10-8 15-7-2 6-8 9-15 7zM28 66c-4-6-9-7-14-5 2 5 8 8 14 5z" fill={GREEN} stroke={GREEN} strokeWidth="1.6" fillOpacity=".9" />
      {Array.from({ length: n }, (_, i) => (
        <ellipse key={i} cx="30" cy={36 - ry} rx={rx} ry={ry} fill={petal} stroke="#fff" strokeWidth=".9" transform={`rotate(${(i * 360) / n} 30 36)`} />
      ))}
      <circle cx="30" cy="36" r="5.5" fill={heart} stroke="#fff" strokeWidth=".8" />
    </g>
  );
}
/** Four seasons: blossom branch, sun, maple leaf, snowflake. */
function Season({ v }: { v: number }) {
  if (v === 0)
    return (
      <g>
        <path d="M10 70C22 60 30 46 46 20M27 54c-6-4-9-10-9-17M35 41c5 0 11 2 14 7" fill="none" stroke="#7a4a24" strokeWidth="3.2" strokeLinecap="round" />
        {[[46, 20], [18, 35], [49, 49], [33, 44], [24, 58]].map(([x, y]) => (
          <g key={x}>
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx={x} cy={y - 4.6} r="4" fill="#ee94b1" stroke="#fff" strokeWidth=".6" transform={`rotate(${a} ${x} ${y})`} />
            ))}
            <circle cx={x} cy={y} r="2" fill="#c43a63" />
          </g>
        ))}
      </g>
    );
  if (v === 1)
    return (
      <g>
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M30 12l4 11h-8z" fill={i % 2 ? '#e8a628' : '#d9542b'} transform={`rotate(${i * 30} 30 42)`} />
        ))}
        <circle cx="30" cy="42" r="15" fill="#f2b632" stroke="#d9542b" strokeWidth="2" />
        <circle cx="26" cy="38" r="5" fill="#fff" opacity=".35" />
      </g>
    );
  if (v === 2)
    return (
      <g>
        <path d="M30 14l5 11 8-5-2 11 11-2-4 8 7 4-13 9 2 6-13-3h-2l-13 3 2-6L5 41l7-4-4-8 11 2-2-11 8 5z" fill="#cf4a22" stroke="#8d2c10" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M30 24v48M30 50L16 38M30 50l14-12" fill="none" stroke="#8d2c10" strokeWidth="2" strokeLinecap="round" />
      </g>
    );
  return (
    <g stroke="#2f78c9" strokeWidth="3" strokeLinecap="round" fill="none">
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={a} d="M30 42V17M30 25l-6-5M30 25l6-5M30 33l-5-4M30 33l5-4" transform={`rotate(${a} 30 42)`} />
      ))}
      <circle cx="30" cy="42" r="3.5" fill="#9cc9f2" />
    </g>
  );
}

export const TileFace = memo(function TileFace({ face }: { face: number }) {
  const { lang } = useI18n();
  const k = kindOf(face);
  const v = face % 4;
  let art;
  let mark = '';
  let tone = INK;
  if (k < 9) {
    art = <Circles n={k + 1} />;
    mark = String(k + 1);
    tone = BLUE;
  } else if (k < 18) {
    art = <Bamboo n={k - 8} />;
    mark = String(k - 8);
    tone = GREEN;
  } else if (k < 27) {
    art = (
      <>
        <Glyph ch={'一二三四五六七八九'[k - 18]} x={13} y={4} s={35} c={INK} />
        <Glyph ch="萬" x={11} y={38} s={38} c={RED} />
      </>
    );
    mark = String(k - 17);
    tone = RED;
  } else if (k < 31) {
    art = <Glyph ch={'東南西北'[k - 27]} x={5} y={18} s={50} c={INK} />;
    mark = (lang === 'fr' ? 'ESON' : 'ESWN')[k - 27];
  } else if (k === 31) art = <Glyph ch="中" x={4} y={15} s={52} c={RED} />;
  else if (k === 32) art = <Glyph ch="發" x={4} y={15} s={52} c={GREEN} />;
  else if (k === 33)
    art = (
      <g fill="none" stroke={BLUE}>
        <rect x="11" y="14" width="38" height="54" rx="4" strokeWidth="4" />
        <rect x="17.5" y="20.5" width="25" height="41" rx="2" strokeWidth="1.6" />
      </g>
    );
  else art = k === 34 ? <Flower v={v} /> : <Season v={v} />;
  // the art leaves the corner free for its large-print mark
  return (
    <svg viewBox="0 0 60 80" className="mj-art" aria-hidden>
      <g transform={mark && k < 27 ? 'translate(6.5 8) scale(.88)' : mark ? 'translate(3 5) scale(.95)' : ''}>{art}</g>
      {mark && (
        <text x="4.5" y="15" fontSize="15" fontWeight="800" fill={tone}>
          {mark}
        </text>
      )}
    </svg>
  );
});
