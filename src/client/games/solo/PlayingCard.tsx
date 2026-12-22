import { useI18n } from '../../i18n';

/** The four suits, drawn so they look the same everywhere (60 × 60 box). */
const SUITS = [
  'M30 4C24 15 8 23 8 36c0 8 6 12 11.5 12 3.5 0 6.5-1.7 8-4.2-.4 5-2.5 9-6.5 12.2h18c-4-3.2-6.1-7.2-6.5-12.2 1.5 2.5 4.5 4.2 8 4.2C46 48 52 44 52 36 52 23 36 15 30 4z',
  'M30 54C22 44 6 35 6 21 6 12 12.5 7 19 7c5 0 9 3 11 8 2-5 6-8 11-8 6.5 0 13 5 13 14 0 14-16 23-24 33z',
  'M30 5a11.5 11.5 0 0 0-9.3 18.3A11.5 11.5 0 1 0 27.5 41c-.4 6-2.5 11-7 15h19c-4.5-4-6.6-9-7-15a11.5 11.5 0 1 0 6.8-17.7A11.5 11.5 0 0 0 30 5z',
  'M30 3C36 14 43 22 51 30 43 38 36 46 30 57 24 46 17 38 9 30 17 22 24 14 30 3z',
];
export function Suit({ s, className }: { s: number; className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} aria-hidden>
      <path d={SUITS[s]} fill="currentColor" />
    </svg>
  );
}

/** Crown, tiara and plumed cap for the king, the queen and the jack. */
function Court({ r }: { r: number }) {
  const gold = { fill: 'url(#pc-gold)', stroke: '#7d5a12', strokeWidth: 1.4, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 80 60" className="pc-court" aria-hidden>
      <defs>
        <linearGradient id="pc-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe7a1" />
          <stop offset=".55" stopColor="#dcb142" />
          <stop offset="1" stopColor="#a87a1c" />
        </linearGradient>
      </defs>
      {r === 12 && (
        <>
          <path d="M14 46C8 32 14 20 27 21c6 0 11 4 13 9 2-5 7-9 13-9 13-1 19 11 13 25z" fill="currentColor" opacity=".9" />
          <path {...gold} d="M13 46C6 30 13 17 28 18c5 .3 9 3 12 7 3-4 7-6.7 12-7 15-1 22 12 15 28h-5c5-13 1-22-9-22-7 0-11 6-11 22h-4c0-16-4-22-11-22-10 0-14 9-9 22z" />
          <path {...gold} d="M37.5 17v-4H33V8.5h4.5V4h5v4.5H47V13h-4.5v4z" />
          <rect {...gold} x="11" y="45" width="58" height="10" rx="3" />
          {[21, 40, 59].map((x, i) => (
            <rect key={x} x={x - 3.5} y="46.7" width="7" height="6.6" rx="1.5" fill={i === 1 ? '#c0392f' : '#2c6fae'} transform={`rotate(45 ${x} 50)`} />
          ))}
        </>
      )}
      {r === 11 && (
        <>
          <path {...gold} d="M10 48L6 22l15 13L27 12l13 20 13-20 6 23 15-13-4 26z" />
          <path d="M18 45l-2-10 9 6 4-14 11 15 11-15 4 14 9-6-2 10z" fill="currentColor" opacity=".9" />
          {[[6, 20], [27, 10], [53, 10], [74, 20]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="4.2" fill="#fffaf0" stroke="#a87a1c" strokeWidth="1.3" />
          ))}
          <circle cx="40" cy="28" r="5" fill="#c0392f" stroke="#7d5a12" strokeWidth="1.3" />
          <rect {...gold} x="10" y="46" width="60" height="8" rx="4" />
        </>
      )}
      {r === 10 && (
        <>
          <path d="M44 32C44 14 58 3 74 5c-3 3-3 5-1 7-4 0-5 2-4 5-4-1-6 1-6 4-4-1-6 1-7 4-3 1-5 4-5 8z" fill="#f4ead0" stroke="#7d5a12" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M48 31C50 19 58 11 68 8" fill="none" stroke="#a87a1c" strokeWidth="1.4" />
          <path d="M9 44C6 26 20 15 36 17c15 1 26 11 27 27z" fill="currentColor" opacity=".92" />
          <path d="M20 41c0-9 5-16 12-19M34 41c0-8 2-13 6-17" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="2" />
          <path {...gold} d="M5 45c10-5 53-6 65 0 3 2 2 8-1 8-20-3-43-3-62 0-4 0-5-6-2-8z" />
          <circle cx="48" cy="34" r="5" {...gold} />
        </>
      )}
    </svg>
  );
}

export function CardFace({ v }: { v: number }) {
  const { lang } = useI18n();
  const s = Math.floor(v / 13);
  const r = v % 13;
  const label = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', ...(lang === 'fr' ? ['V', 'D', 'R'] : ['J', 'Q', 'K'])][r];
  return (
    <span className={'pc-face ' + (s % 2 ? 'pc-red' : 'pc-black') + (r > 9 ? ' pc-royal' : '')}>
      <span className="pc-top">
        <b className={label.length > 1 ? 'is-ten' : ''}>{label}</b>
        <Suit s={s} />
      </span>
      {r > 9 ? (
        <span className="pc-mid">
          <Court r={r} />
          <Suit s={s} className="pc-under" />
        </span>
      ) : (
        <span className="pc-mid">
          <Suit s={s} className={'pc-big' + (r ? '' : ' pc-ace')} />
        </span>
      )}
    </span>
  );
}
export function CardBack() {
  return (
    <span className="pc-back">
      <svg viewBox="0 0 40 40" aria-hidden>
        <path d="M20 5l4.4 9.3 10.2 1.3-7.5 7 1.9 10.1L20 27.8l-9 4.9 1.9-10.1-7.5-7 10.2-1.3z" />
      </svg>
    </span>
  );
}
