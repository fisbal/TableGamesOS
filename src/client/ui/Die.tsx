/** A classic ivory die with real pips. Shared by every dice game. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Die({
  value,
  size = 'md',
  state,
  onClick,
  rolling,
  seed = 0,
  testId,
  label,
}: {
  value: number;
  size?: 'sm' | 'md' | 'lg';
  state?: 'selected' | 'dim' | 'scoring';
  onClick?: () => void;
  rolling?: boolean;
  seed?: number;
  testId?: string;
  label?: string;
}) {
  const Tag = (onClick ? 'button' : 'div') as 'button';
  const tilt = ((seed * 37) % 21) - 10;
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={['die', `die-${size}`, state ? `is-${state}` : '', rolling ? 'is-rolling' : '', onClick ? 'is-clickable' : ''].join(' ')}
      style={{ ['--tilt' as any]: `${tilt}deg`, ['--d' as any]: `${(seed % 6) * 45}ms` }}
      data-testid={testId}
      data-value={value}
      aria-label={label ?? String(value)}
      aria-pressed={onClick ? state === 'selected' : undefined}
    >
      <span className="die-face">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={'pip' + (PIPS[value]?.includes(i) ? ' on' : '') + (value === 1 && i === 4 ? ' red' : '')} />
        ))}
      </span>
    </Tag>
  );
}
