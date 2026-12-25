import { FOUR, PAUSE, PRISM, TURN, TWO, colourOf, isPrism, kindOf } from '../../../games/finalo/logic';
import { useI18n } from '../../i18n';

/* Our own four marks: every colour also has a shape, so nobody has to rely on colour alone. */
const SHAPES = [
  // coral: a flower
  'M12 7.2a4.6 4.6 0 1 1 4.800 4.800 4.600 4.600 0 1 1-4.800 4.800 4.600 4.600 0 1 1-4.800-4.800A4.600 4.600 0 1 1 12 7.200z',
  // amber: a sun
  'M12 1l2.400 4.500 4.900-1.500-1.500 4.900L23 12l-5.200 3.100 1.500 4.900-4.900-1.500L12 23l-2.400-4.500-4.900 1.500 1.500-4.900L1 12l5.200-3.100L4.700 4l4.900 1.500z',
  // lagoon: a drop
  'M12 1.500c4.200 5 7.300 8.700 7.300 12.900a7.300 7.300 0 0 1-14.600 0C4.700 10.200 7.800 6.500 12 1.500z',
  // violet: a cut gem
  'M12 1.500L21.500 12 12 22.500 2.500 12z',
];

export function Mark({ c, className }: { c: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d={SHAPES[c]} fill="currentColor" />
    </svg>
  );
}

/** The four marks together: Prism cards and the card back. */
function Four({ className }: { className?: string }) {
  const at = ['0 0', '24 0', '0 24', '24 24'];
  return (
    <svg viewBox="-2 -2 52 52" className={className} aria-hidden>
      {at.map((p, i) => (
        <path key={i} d={SHAPES[i]} fill={`var(--f${i})`} stroke="rgba(255,255,255,.85)" strokeWidth=".9" strokeLinejoin="round" transform={`translate(${p})`} />
      ))}
    </svg>
  );
}

function Glyph({ k }: { k: number }) {
  if (k === PAUSE)
    return (
      <svg viewBox="0 0 40 40" className="fo-glyph" aria-hidden>
        <rect x="9" y="7" width="8" height="26" rx="3" fill="currentColor" />
        <rect x="23" y="7" width="8" height="26" rx="3" fill="currentColor" />
      </svg>
    );
  if (k === TURN)
    return (
      <svg viewBox="0 0 40 40" className="fo-glyph" aria-hidden>
        <path d="M11 34V17a9 9 0 0 1 18 0v8" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
        <path d="M20 23h18l-9 12z" fill="currentColor" stroke="currentColor" strokeWidth="1.500" strokeLinejoin="round" />
      </svg>
    );
  return <b className={'fo-num' + (k > 9 ? ' is-plus' : '') + (k === 6 || k === 9 ? ' is-lined' : '')}>{k === TWO ? '+2' : k === FOUR ? '+4' : k}</b>;
}

export function FCard({ c, state = '', onClick, testId }: { c: number | 'back'; state?: string; onClick?: () => void; testId?: string }) {
  const { t } = useI18n();
  if (c === 'back')
    return (
      <div className={'fo-card fo-back ' + state} data-testid={testId}>
        <span className="fo-back-ring">
          <Four />
        </span>
      </div>
    );
  const k = kindOf(c);
  const col = colourOf(c);
  const Tag = (onClick ? 'button' : 'div') as 'button';
  const btn = onClick ? { type: 'button' as const, onClick } : {};
  const label = (k >= PAUSE ? t('finalo.k.' + k) : String(k)) + (col >= 0 ? ', ' + t('finalo.c.' + col) : '');
  return (
    <Tag className={`fo-card ${isPrism(c) ? 'fo-prism' : 'fo-c' + col} ${state}`} {...btn} data-card={c} data-testid={testId} aria-label={label}>
      <span className="fo-corner">
        {k === PRISM ? null : <Glyph k={k} />}
        {col >= 0 && <Mark c={col} />}
      </span>
      <span className="fo-mid">
        {col >= 0 ? <Mark c={col} className="fo-emblem" /> : <Four className="fo-emblem" />}
        {k !== PRISM && <Glyph k={k} />}
      </span>
      <span className="fo-corner is-br">
        {k === PRISM ? null : <Glyph k={k} />}
        {col >= 0 && <Mark c={col} />}
      </span>
    </Tag>
  );
}
