/** Who the human faces are: invented people, each a recipe of shape targets. Nobody real was used as a model. */
import { avatarDef, SKINS, skinOf } from '../../../shared/avatars';
import type { Extra, Hat } from '../../../shared/avatars';

export type Locks = 'afro01' | 'bob01' | 'bob02' | 'braid01' | 'long01' | 'ponytail01' | 'short01' | 'short02' | 'short03' | 'short04';
export interface Person {
  /** shares of the three base types, adding up to one */
  mix: [african: number, asian: number, caucasian: number];
  shape: Record<string, number>;
  skin: string;
  /** warmth of the cheeks, 0..1 */
  blush: number;
  lips: string;
  /** 0 = bare lips, 1 = lipstick */
  lipstick: number;
  eyes: string;
  /** which drawing (1-12), its colour and strength */
  brow: { n: number; color: string; thick: number };
  /** eye make-up; none = bare */
  shadow?: string;
  liner: number;
  freckles?: number;
  stubble?: number;
  beard?: 'moustache' | 'handlebar' | 'goatee';
  /** the haircut; none = shaved */
  locks?: Locks;
  /** makes it larger */
  puff?: number;
  /** what hangs below the chin: 1 = as drawn, 0 = nothing */
  length?: number;
  with?: ('topknot' | 'topbun' | 'buns' | 'fringe' | 'mohawk' | 'curls' | 'band')[];
  hair: string;
  hairTip?: string;
  /** skin picture for light skin */
  face?: 'her1' | 'her2' | 'her3' | 'him1' | 'him2' | 'him3';
  /** what the android's own outfit leaves out on a human head */
  without?: (Hat | Extra)[];
}

const her = { blush: 0.5, lipstick: 0.6, liner: 0.85 }, him = { blush: 0.3, lips: '#a5655a', lipstick: 0, liner: 0 };
type Recipe = Omit<Person, 'skin'>;
const PEOPLE: Record<string, Recipe> = {
  stella: {
    ...her, mix: [0, 0.12, 0.88], shape: { 'head-oval': 0.5, 'eye-scale-incr': 0.65, 'cheek-bones-incr': 0.4, 'mouth-upperlip-volume-incr': 0.4, 'mouth-lowerlip-volume-incr': 0.35, 'nose-point-up': 0.3, 'nose-scale-horiz-decr': 0.25, 'chin-width-decr': 0.3 },
    lips: '#d4637a', eyes: '#4a90c8', brow: { n: 2, color: '#9a6a3c', thick: 0.8 }, shadow: '#c98a5c', locks: 'long01', face: 'her1', hair: '#dcb070', hairTip: '#ffe0a0', without: ['starGlasses'],
  },
  luna: {
    ...her, mix: [0, 0.3, 0.7], shape: { 'head-invertedtriangular': 0.4, 'eye-scale-incr': 0.7, 'cheek-bones-incr': 0.6, 'eye-corner2-up': 0.5, 'nose-scale-horiz-decr': 0.3, 'mouth-upperlip-volume-incr': 0.35, 'mouth-lowerlip-volume-incr': 0.4 },
    lips: '#8f4fa8', eyes: '#8a6cd8', brow: { n: 11, color: '#6d6a86', thick: 0.95 }, shadow: '#7a5cc0', liner: 1, locks: 'long01', face: 'her2', hair: '#cfd0e6', hairTip: '#8a6bff',
  },
  ruby: {
    ...her, mix: [0, 0, 1], shape: { 'head-round': 0.3, 'eye-scale-incr': 0.6, 'nose-point-up': 0.5, 'nose-scale-horiz-decr': 0.2, 'mouth-lowerlip-volume-incr': 0.4, 'mouth-cupidsbow-incr': 0.5, 'chin-width-decr': 0.2 },
    lips: '#d01c34', lipstick: 0.85, eyes: '#4f9a62', brow: { n: 8, color: '#6a1c1c', thick: 0.75 }, shadow: '#b8705c', freckles: 0.7, locks: 'long01', length: 0.25, face: 'her3', hair: '#9c1c26', hairTip: '#c2303a',
  },
  kira: {
    ...her, mix: [0, 0.85, 0.15], shape: { 'head-oval': 0.4, 'eye-scale-incr': 0.7, 'chin-width-decr': 0.35, 'mouth-upperlip-volume-incr': 0.3, 'mouth-lowerlip-volume-incr': 0.3, 'nose-point-up': 0.2 },
    blush: 0.6, lips: '#d8487a', eyes: '#5a3420', brow: { n: 4, color: '#3a2020', thick: 0.75 }, shadow: '#d77aa0', liner: 1, locks: 'ponytail01', with: ['buns', 'fringe'], face: 'her2', hair: '#ff62b4', hairTip: '#7c5cff',
  },
  maya: {
    ...her, mix: [0.8, 0, 0.2], shape: { 'head-oval': 0.4, 'eye-scale-incr': 0.65, 'cheek-bones-incr': 0.45, 'nose-width1-decr': 0.25, 'chin-width-decr': 0.2, 'nose-scale-horiz-decr': 0.3 },
    lips: '#b03040', eyes: '#7a4a20', brow: { n: 1, color: '#1d120d', thick: 1 }, shadow: '#b06a2a', locks: 'afro01', with: ['curls', 'band'], puff: 1.3, hair: '#3a2014',
  },
  coco: {
    ...her, mix: [0.1, 0.1, 0.8], shape: { 'head-oval': 0.6, 'eye-scale-incr': 0.6, 'cheek-bones-incr': 0.7, 'eye-corner2-up': 0.35, 'neck-scale-vert-incr': 0.3, 'nose-scale-horiz-decr': 0.35, 'mouth-upperlip-volume-incr': 0.45, 'mouth-lowerlip-volume-incr': 0.4 },
    lips: '#b01028', lipstick: 0.9, eyes: '#8a5a30', brow: { n: 2, color: '#2c1a12', thick: 0.85 }, shadow: '#8a5a44', liner: 1, locks: 'ponytail01', length: 0, with: ['topbun'], face: 'her1', hair: '#3f241a',
  },
  jade: {
    ...her, mix: [0.05, 0.55, 0.4], shape: { 'head-round': 0.35, 'eye-scale-incr': 0.7, 'cheek-bones-incr': 0.3, 'nose-point-up': 0.3, 'mouth-lowerlip-volume-incr': 0.4, 'mouth-upperlip-volume-incr': 0.3 },
    lips: '#c8506a', eyes: '#3f9a68', brow: { n: 10, color: '#1c1a16', thick: 0.9 }, shadow: '#5a9a78', locks: 'ponytail01', face: 'her3', hair: '#16352a', hairTip: '#35c57a',
  },
  nova: {
    ...her, mix: [0, 0, 1], shape: { 'head-square': 0.25, 'eye-scale-incr': 0.6, 'nose-curve-concave': 0.4, 'nose-point-up': 0.3, 'cheek-bones-incr': 0.4, 'chin-prominent-incr': 0.2, 'mouth-scale-horiz-incr': 0.3 },
    blush: 0.65, lips: '#d4706a', lipstick: 0.35, eyes: '#58a8c8', brow: { n: 12, color: '#8a4520', thick: 0.8 }, liner: 0.5, freckles: 1, locks: 'long01', length: 0.3, face: 'her1', hair: '#c4562a', hairTip: '#e07a3c',
  },
  regina: {
    ...her, mix: [1, 0, 0], shape: { 'head-diamond': 0.4, 'eye-scale-incr': 0.65, 'cheek-bones-incr': 0.6, 'nose-scale-horiz-decr': 0.2, 'mouth-lowerlip-volume-incr': 0.3, 'forehead-scale-vert-incr': 0.2 },
    lips: '#8e1c40', lipstick: 0.75, eyes: '#7a4a1c', brow: { n: 11, color: '#120b08', thick: 1 }, shadow: '#c08a30', liner: 1, locks: 'braid01', hair: '#2c1a12', hairTip: '#8a5a24',
  },
  pixel: {
    ...her, mix: [0.1, 0.6, 0.3], shape: { 'head-round': 0.5, 'eye-scale-incr': 0.8, 'nose-point-up': 0.45, 'nose-scale-horiz-decr': 0.2, 'mouth-scale-horiz-decr': 0.2, 'chin-height-decr': 0.2 },
    blush: 0.6, lips: '#e0588a', eyes: '#2a9ab0', brow: { n: 5, color: '#1a5a66', thick: 0.9 }, shadow: '#4ab0c0', locks: 'long01', length: 0.35, face: 'her2', hair: '#19b3c7', hairTip: '#a7f5ee',
  },
  rex: {
    ...him, mix: [0, 0, 1], shape: { 'head-square': 0.35, 'chin-prominent-incr': 0.25, 'chin-width-incr': 0.2, 'cheek-bones-incr': 0.3, 'eye-scale-incr': 0.45, 'chin-cleft-incr': 0.4 },
    eyes: '#7a5a30', brow: { n: 8, color: '#3a2417', thick: 1.2 }, stubble: 0.7, beard: 'goatee', locks: 'short02', face: 'him1', hair: '#4a2e1c',
  },
  ace: {
    ...him, mix: [0, 0, 1], shape: { 'head-oval': 0.4, 'cheek-bones-incr': 0.6, 'eye-scale-incr': 0.4, 'nose-hump-incr': 0.3, 'nose-scale-horiz-decr': 0.2, 'chin-prominent-incr': 0.3 },
    eyes: '#5a7a9a', brow: { n: 3, color: '#17120f', thick: 1 }, stubble: 0.15, beard: 'moustache', locks: 'short04', face: 'him2', hair: '#1c1714',
  },
  duke: {
    ...him, mix: [0, 0.1, 0.9], shape: { 'head-rectangular': 0.5, 'chin-width-incr': 0.35, 'nose-hump-incr': 0.4, 'nose-volume-incr': 0.25, 'cheek-bones-incr': 0.4, 'eye-scale-incr': 0.4 },
    eyes: '#6a8a5a', brow: { n: 9, color: '#5a3518', thick: 0.9 }, stubble: 0.9, beard: 'handlebar', locks: 'short02', face: 'him1', hair: '#6b3f1d',
  },
  ziggy: {
    ...him, mix: [0.9, 0, 0.1], shape: { 'head-oval': 0.4, 'cheek-bones-incr': 0.4, 'nose-scale-horiz-decr': 0.2, 'eye-scale-incr': 0.5, 'chin-prominent-incr': 0.2 },
    lips: '#8d4a40', eyes: '#5a3418', brow: { n: 12, color: '#150c08', thick: 1.2 }, stubble: 0.3, beard: 'moustache', locks: 'afro01', with: ['curls'], puff: 1.16, hair: '#2c1810', without: ['shades'],
  },
  turbo: {
    ...him, mix: [0, 0.35, 0.65], shape: { 'head-invertedtriangular': 0.4, 'chin-width-incr': 0.15, 'cheek-bones-incr': 0.5, 'eye-scale-incr': 0.55, 'nose-scale-horiz-decr': 0.2 },
    eyes: '#4aa0d8', brow: { n: 10, color: '#8a8f9c', thick: 1.2 }, locks: 'short01', puff: 1.06, face: 'him2', hair: '#dfe6f2', without: ['shades'],
  },
  kenzo: {
    ...him, mix: [0, 0.9, 0.1], shape: { 'head-oval': 0.2, 'cheek-bones-incr': 0.4, 'chin-prominent-incr': 0.2, 'eye-scale-incr': 0.5, 'nose-greek-incr': 0.1 },
    eyes: '#4a2c1c', brow: { n: 1, color: '#14110f', thick: 1.2 }, stubble: 0.25, beard: 'goatee', locks: 'short04', with: ['topknot'], face: 'him3', hair: '#1a171c', without: ['headband'],
  },
  bolt: {
    ...him, mix: [1, 0, 0], shape: { 'head-square': 0.4, 'chin-width-incr': 0.25, 'cheek-bones-incr': 0.5, 'eye-scale-incr': 0.4, 'nose-scale-horiz-decr': 0.1, 'chin-prominent-incr': 0.3 },
    lips: '#7a4038', eyes: '#8a7a28', brow: { n: 4, color: '#0f0a08', thick: 1.1 }, stubble: 0.5, with: ['mohawk'], hair: '#d9ee3a', hairTip: '#ff5a2e',
  },
  milo: {
    ...him, mix: [0.45, 0, 0.55], shape: { 'head-round': 0.35, 'eye-scale-incr': 0.65, 'nose-point-up': 0.2, 'ear-wing-incr': 0.3, 'mouth-lowerlip-volume-incr': 0.2, 'mouth-scale-horiz-incr': 0.2 },
    blush: 0.45, eyes: '#5a8a3c', brow: { n: 11, color: '#2a1810', thick: 1.1 }, freckles: 0.6, locks: 'afro01', with: ['curls'], puff: 0.98, face: 'him2', hair: '#4a2c1a',
  },
  marin: {
    ...him, mix: [0, 0, 1], shape: { 'head-square': 0.5, 'chin-width-incr': 0.3, 'nose-volume-incr': 0.2, 'cheek-volume-incr': 0.2, 'eye-scale-incr': 0.4, 'chin-cleft-incr': 0.5 },
    blush: 0.55, eyes: '#4a90c8', brow: { n: 9, color: '#a88a5c', thick: 0.9 }, stubble: 0.6, beard: 'moustache', locks: 'short02', face: 'him3', hair: '#c9aa74',
  },
  gusto: {
    ...him, mix: [0, 0, 1], shape: { 'head-round': 0.5, 'cheek-volume-incr': 0.5, 'nose-volume-incr': 0.4, 'nose-point-width-incr': 0.3, 'eye-scale-incr': 0.5, 'chin-width-incr': 0.2 },
    blush: 0.6, eyes: '#6a4426', brow: { n: 9, color: '#201410', thick: 1.1 }, stubble: 0.3, beard: 'handlebar', locks: 'short01', face: 'him1', hair: '#241713',
  },
};
export const HUMANS = Object.keys(PEOPLE);

const blend = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** The person behind a choice ("stella" or "stella-5"). */
export function personOf(word: string): Person | undefined {
  const p = PEOPLE[avatarDef(word)?.id ?? ''], skin = SKINS[skinOf(word)]!;
  return p && { ...p, skin, lips: p.lipstick > 0.3 ? p.lips : blend(skin, '#8e3b3a', 0.42) };
}
