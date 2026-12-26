/** A real cube of a die, drawn with CSS: it is thrown, tumbles in 3D and always lands on its value. */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
type V3 = [number, number, number];
/** Face value, how it is put on the cube, and where it looks (x right, y down, z to you). */
const FACES: [number, string, V3][] = [
  [1, 'rotateY(0deg)', [0, 0, 1]],
  [6, 'rotateY(180deg)', [0, 0, -1]],
  [3, 'rotateY(90deg)', [1, 0, 0]],
  [4, 'rotateY(-90deg)', [-1, 0, 0]],
  [2, 'rotateX(90deg)', [0, -1, 0]],
  [5, 'rotateX(-90deg)', [0, 1, 0]],
];
/** The turn that brings each value to the front. */
const TURN: Record<number, [('x' | 'y'), number]> = { 1: ['y', 0], 6: ['y', 180], 3: ['y', -90], 4: ['y', 90], 2: ['x', -90], 5: ['x', 90] };
const spin = ([x, y, z]: V3, [axis, deg]: ['x' | 'y', number]): V3 => {
  const a = (deg * Math.PI) / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  return axis === 'x' ? [x, y * c - z * s, y * s + z * c] : [x * c + z * s, y, -x * s + z * c];
};

export interface CubeProps {
  value: number;
  /** changes with each throw, so that dice fall differently */
  seed?: number;
  rolling?: boolean;
  red?: boolean;
  state?: '' | 'picked' | 'hit' | 'dim';
  onClick?(): void;
  testId?: string;
  label?: string;
}

export function Cube({ value, seed = 0, rolling, red, state = '', onClick, testId, label }: CubeProps) {
  const Tag = (onClick ? 'button' : 'span') as 'button';
  const turn = TURN[value]!;
  const r = (k: number) => ((Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': state === 'picked' } : {})}
      className={`tr-die${red ? ' is-red' : ''}${rolling ? ' is-rolling' : ''}${state ? ' is-' + state : ''}`}
      style={{
        ['--fx' as any]: `${Math.round(r(1) * 260 - 130)}px`,
        ['--rx' as any]: `${(r(2) < 0.5 ? -1 : 1) * (540 + Math.round(r(3) * 360))}deg`,
        ['--ry' as any]: `${(r(4) < 0.5 ? -1 : 1) * (360 + Math.round(r(5) * 360))}deg`,
        ['--rz' as any]: `${Math.round(r(6) * 14 - 7)}deg`,
        ['--late' as any]: `${Math.round(r(7) * 140)}ms`,
      }}
      data-testid={testId}
      data-value={value}
      aria-label={label ?? String(value)}
    >
      <span className="tr-toss">
        <span className="tr-cube">
          <span className="tr-turn" style={{ transform: `rotate${turn[0].toUpperCase()}(${turn[1]}deg)` }}>
            {FACES.map(([n, put, looks]) => {
              const [x, y, z] = spin(looks, turn);
              return (
                <span key={n} className="tr-face" style={{ transform: `${put} translateZ(var(--h))`, ['--b' as any]: 0.86 + z * 0.14 - y * 0.12 - x * 0.1 }}>
                  {PIPS[n]!.map((p) => (
                    <i key={p} style={{ gridArea: `${Math.floor(p / 3) + 1} / ${(p % 3) + 1}` }} />
                  ))}
                </span>
              );
            })}
          </span>
        </span>
      </span>
    </Tag>
  );
}
