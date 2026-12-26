import type { Extra, Hat } from '../../../shared/avatars';

/** Who the human faces are: invented people, each a recipe of shape targets. Nobody real was used as a model. */
export type Style = 'real' | 'toon';
export interface Person {
  /** shares of the three base types, adding up to one */
  mix: [african: number, asian: number, caucasian: number];
  shape: Record<string, number>;
  skin: string;
  /** warmth of cheeks and nose, 0..1 */
  blush: number;
  lips: string;
  /** 0 = bare lips, 1 = lipstick */
  lipstick: number;
  eyes: string;
  brow: { color: string; thick: number; arch: number };
  /** eye make-up; none = bare */
  shadow?: string;
  liner: number;
  freckles?: number;
  stubble?: number;
  cut: 'waves' | 'afro' | 'crop' | 'fade' | 'topknot' | 'buns';
  /** hair mesh of the realistic style; none = the ribbons of `cut` */
  locks?: 'afro01' | 'bob01' | 'bob02' | 'braid01' | 'long01' | 'ponytail01' | 'short01' | 'short02' | 'short03' | 'short04';
  /** makes the hair mesh larger */
  puff?: number;
  /** skin picture for light skin */
  face?: 'her1' | 'her2' | 'her3' | 'him1' | 'him2' | 'him3';
  /** eyebrow drawing, 1-12 */
  brows?: number;
  hair: string;
  hairTip?: string;
  /** what the android's own outfit leaves out on a human head */
  without?: (Hat | Extra)[];
}

export const PEOPLE: Record<string, Person> = {
  stella: {
    mix: [0, 0.12, 0.88], shape: { 'head-oval': 0.5, 'eye-scale-incr': 0.65, 'cheek-bones-incr': 0.4, 'mouth-upperlip-volume-incr': 0.4, 'mouth-lowerlip-volume-incr': 0.35, 'nose-point-up': 0.3, 'nose-scale-horiz-decr': 0.25, 'chin-width-decr': 0.3 },
    skin: '#f0c4a4', blush: 0.55, lips: '#d4637a', lipstick: 0.55, eyes: '#4a90c8', brow: { color: '#9a6a3c', thick: 0.8, arch: 0.6 }, shadow: '#c98a5c', liner: 0.8, cut: 'waves', locks: 'long01', face: 'her1', brows: 2, without: ['starGlasses'], hair: '#e8b95a', hairTip: '#ffe0a0',
  },
  maya: {
    mix: [0.8, 0, 0.2], shape: { 'head-oval': 0.4, 'eye-scale-incr': 0.65, 'cheek-bones-incr': 0.45, 'nose-width1-decr': 0.25, 'chin-width-decr': 0.2, 'nose-scale-horiz-decr': 0.3 },
    skin: '#8d5638', blush: 0.4, lips: '#a63a44', lipstick: 0.6, eyes: '#6a3d1c', brow: { color: '#1d120d', thick: 0.95, arch: 0.7 }, shadow: '#b06a2a', liner: 0.9, cut: 'afro', locks: 'afro01', puff: 1.3, face: 'her1', brows: 1, hair: '#2b1710',
  },
  kira: {
    mix: [0, 0.85, 0.15], shape: { 'head-oval': 0.4, 'eye-scale-incr': 0.70, 'chin-width-decr': 0.35, 'mouth-upperlip-volume-incr': 0.3, 'mouth-lowerlip-volume-incr': 0.3, 'nose-point-up': 0.2 },
    skin: '#f3d0b4', blush: 0.6, lips: '#d8487a', lipstick: 0.6, eyes: '#4c2d1a', brow: { color: '#2a1a18', thick: 0.75, arch: 0.35 }, shadow: '#d77aa0', liner: 1, cut: 'buns', locks: 'ponytail01', face: 'her2', brows: 4, hair: '#ff62b4', hairTip: '#7c5cff',
  },
  rex: {
    mix: [0, 0, 1], shape: { 'head-square': 0.35, 'chin-prominent-incr': 0.25, 'chin-width-incr': 0.2, 'cheek-bones-incr': 0.3, 'eye-scale-incr': 0.45, 'chin-cleft-incr': 0.4 },
    skin: '#dfa987', blush: 0.35, lips: '#b8695c', lipstick: 0, eyes: '#7a5a30', brow: { color: '#3a2417', thick: 1.35, arch: 0.15 }, liner: 0, stubble: 0.7, cut: 'crop', locks: 'short02', face: 'him1', brows: 8, hair: '#4a2e1c',
  },
  ziggy: {
    mix: [0.9, 0, 0.1], shape: { 'head-oval': 0.4, 'cheek-bones-incr': 0.4, 'nose-scale-horiz-decr': 0.2, 'eye-scale-incr': 0.50, 'chin-prominent-incr': 0.2 },
    skin: '#754629', blush: 0.25, lips: '#8d4a40', lipstick: 0, eyes: '#4a2a14', brow: { color: '#150c08', thick: 1.3, arch: 0.25 }, liner: 0, stubble: 0.35, cut: 'fade', locks: 'afro01', face: 'him2', brows: 12, without: ['shades'], hair: '#1c100b',
  },
  kenzo: {
    mix: [0, 0.9, 0.1], shape: { 'head-oval': 0.2, 'cheek-bones-incr': 0.4, 'chin-prominent-incr': 0.2, 'eye-scale-incr': 0.50, 'nose-greek-incr': 0.1 },
    skin: '#e3b48c', blush: 0.3, lips: '#b9776a', lipstick: 0, eyes: '#38221a', brow: { color: '#14110f', thick: 1.25, arch: 0.2 }, liner: 0, stubble: 0.25, cut: 'topknot', locks: 'short04', face: 'him3', brows: 1, without: ['headband'], hair: '#17151a',
  },
};

/** Skin colours to choose from, light to dark. */
export const SKINS = ['#f7d9c4', '#f0c4a4', '#e3b48c', '#cf9a6e', '#b57b50', '#965c3a', '#734428', '#4f2c1a'];
/** The same person with another skin: bare lips and cheeks follow. */
export function withSkin(p: Person, skin: string | undefined): Person {
  if (!skin || skin === p.skin) return p;
  const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  return { ...p, skin, lips: p.lipstick > 0.3 ? p.lips : mix(skin, '#8e3b3a', 0.42) };
}
