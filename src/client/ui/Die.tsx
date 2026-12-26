/**
 * The dice of every dice game: white, six colours of clear resin, ice, fire, light and gold.
 * The pictures are ray traced by scripts/render-dice.py: <skin>.webp = the six values, <skin>-roll.webp = one tumble.
 */
import { useEffect } from 'react';
import { TIERS } from '../../shared/dice';

const files = import.meta.glob<string>('./dice/*.webp', { eager: true, import: 'default', query: '?url' });
const COLORS = ['ruby', 'sapphire', 'amber', 'emerald', 'amethyst', 'cognac'] as const;
export type Skin = 'white' | 'ice' | 'fire' | 'light' | 'gold' | (typeof COLORS)[number];
const GLOW: Record<Skin, string> = { white: '#e8e2d4', ice: '#5fd8ff', fire: '#ff6a1a', light: '#fff1b8', gold: '#ffcf5a', ruby: '#ff2436', sapphire: '#2a78ff', amber: '#ffae1e', emerald: '#2fdc68', amethyst: '#a848ff', cognac: '#c8602a' };
const url = (name: string) => `url("${files[`./dice/${name}.webp`]}")`;

/** Loads the pictures before the first throw, so that no die shows up late. */
export function useDicePictures() {
  useEffect(() => {
    for (const src of Object.values(files)) new Image().src = src;
  }, []);
}

export interface DieProps {
  value: number;
  /** place on the table: gives the die its colour */
  index?: number;
  /** how good its owner's dice are (src/shared/dice.ts) */
  tier?: number;
  /** a given look, whatever the tier */
  skin?: Skin;
  /** changes with each throw, so that dice fall differently */
  seed?: number;
  rolling?: boolean;
  state?: '' | 'picked' | 'hit' | 'dim';
  onClick?(): void;
  className?: string;
  testId?: string;
  label?: string;
}

export function Die({ value, index = 0, tier = 0, skin, seed = 0, rolling, state = '', onClick, className = '', testId, label }: DieProps) {
  const Tag = (onClick ? 'button' : 'span') as 'button';
  const look = skin ?? (TIERS[tier] === 'color' ? COLORS[index % COLORS.length]! : (TIERS[tier] as Skin));
  const r = (k: number) => ((Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': state === 'picked' } : {})}
      className={`die ${className}${onClick ? ' is-clickable' : ''}${rolling ? ' is-rolling' : ''}${state ? ' is-' + state : ''}`}
      style={{
        ['--glow' as any]: GLOW[look],
        ['--fx' as any]: `${Math.round(r(1) * 260 - 130)}px`,
        ['--rz' as any]: `${Math.round(r(6) * 14 - 7)}deg`,
        ['--spin' as any]: `${Math.round(r(3) * 360)}deg`,
        ['--late' as any]: `${Math.round(r(7) * 140)}ms`,
      }}
      data-testid={testId}
      data-value={value}
      data-skin={look}
      aria-label={label ?? String(value)}
    >
      {state === 'picked' && <span className="die-ring" />}
      <span className="die-toss">
        <span className="die-still" style={{ backgroundImage: url(look), backgroundPositionX: `${(value - 1) * 20}%` }} />
        {rolling && <span className="die-roll" style={{ backgroundImage: url(look + '-roll'), animationDirection: r(4) < 0.5 ? 'reverse' : 'normal' }} />}
      </span>
    </Tag>
  );
}

/** The colours of the show when somebody gets better dice. */
export const TIER_SPARKS = [['#fff'], ['#ff2436', '#2a78ff', '#ffae1e', '#2fdc68', '#a848ff'], ['#e9fbff', '#7fe0ff', '#38b6ff'], ['#fff3b0', '#ffb52e', '#ff5a1a', '#d92c10'], ['#fff', '#ffd1f0', '#bff4ff', '#fff3b0', '#c9b6ff'], ['#fff6cf', '#ffd75a', '#e0a320']];

/** A tiny die next to a player: how good their dice are, from 1 to 6. */
export function TierDie({ tier, label }: { tier: number; label: string }) {
  return (
    <span className="tier-die" title={label} data-tier={tier}>
      <Die value={tier + 1} tier={tier} index={1} label={label} />
    </span>
  );
}
