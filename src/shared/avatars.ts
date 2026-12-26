/** The twenty androids a player can choose from. Data only: the chooser reads it without loading the 3D code. */

export type Hair =
  | 'none' | 'long' | 'bob' | 'pixie' | 'ponytail' | 'buns' | 'topbun' | 'afro' | 'mohawk' | 'spikes'
  | 'quiff' | 'crop' | 'topknot' | 'curls' | 'braids';
export type Hat = 'crown' | 'tiara' | 'fedora' | 'cowboy' | 'tophat' | 'cap' | 'beret' | 'sailor' | 'toque' | 'headphones' | 'headband' | 'space' | 'bow' | 'cat';
export type Extra = 'cape' | 'skirt' | 'gown' | 'tails' | 'bowtie' | 'pearls' | 'scarf' | 'earrings' | 'medallion' | 'pack' | 'shades' | 'roundGlasses' | 'starGlasses' | 'flower';
export type Pattern = 'plain' | 'sequins' | 'stripes' | 'dots' | 'zigzag' | 'circuit' | 'sash';
export type Dance = 'pump' | 'spin' | 'disco' | 'jump';

export interface Look {
  /** shell of the head, and of the body where the outfit leaves it bare */
  shell: string;
  joints: string;
  /** 0 = lacquer, 1 = polished metal */
  metal?: number;
  build: 'slim' | 'soft' | 'lean' | 'strong' | 'broad';
  top: string;
  /** 0 = bare arms, 1 = down to the wrist */
  sleeve: number;
  gloves?: string;
  legs: string;
  /** 0 = shorts, 1 = down to the ankle */
  legLength: number;
  boots: string;
  /** 0 = shoes, 1 = up to the knee */
  bootHeight: number;
  belt?: string;
  /** thin lines on the outfit; they glow a little */
  trim: string;
  shirt?: string;
  pattern?: Pattern;
  accent: string;
  hair: Hair;
  hairColor: string;
  hairTip?: string;
  hat?: Hat;
  hatColor?: string;
  extras?: Extra[];
  extraColor?: string;
  eyes: string;
  /** features glow on a dark glass instead of being painted on the shell */
  glass?: boolean;
  eyeStyle: 'round' | 'cat' | 'star' | 'bar' | 'soft' | 'diamond';
  lips?: string;
  beard?: 'moustache' | 'handlebar' | 'goatee' | 'stubble';
}

export interface AvatarDef {
  id: string;
  name: string;
  /** how it talks about itself: "la meilleure" / "le meilleur" */
  she: boolean;
  color: string;
  dance: Dance;
  /** how much it swings while it walks */
  swagger: number;
  /** voice pitch */
  pitch: number;
  look: Look;
}

const A = (id: string, name: string, she: boolean, color: string, dance: Dance, swagger: number, pitch: number, look: Look): AvatarDef => ({ id, name, she, color, dance, swagger, pitch, look });

export const AVATARS: AvatarDef[] = [
  A('stella', 'Stella', true, '#f2c14e', 'spin', 1.2, 1.35, {
    shell: '#f3c9a4', joints: '#caa04a', build: 'soft', top: '#f0b429', sleeve: 0.9, legs: '#f0b429', legLength: 0.12, boots: '#fff4d6', bootHeight: 1, trim: '#fff3c4', pattern: 'sequins', accent: '#fff0b8',
    hair: 'long', hairColor: '#ffd873', hairTip: '#ff8fc0', extras: ['starGlasses', 'skirt'], extraColor: '#f5b92e', eyes: '#3d8fe0', eyeStyle: 'star', lips: '#ff5f8f',
  }),
  A('rex', 'Rex', false, '#c43b4e', 'pump', 1, 0.7, {
    shell: '#dfae82', joints: '#7a1e2c', build: 'broad', top: '#8e1b2e', sleeve: 1, gloves: '#f7f1e3', legs: '#2a1420', legLength: 1, boots: '#c99b32', bootHeight: 0.7, belt: '#e5b842', trim: '#f4cf6a', shirt: '#f7f1e3', accent: '#f4cf6a',
    hair: 'crop', hairColor: '#3a2417', hat: 'crown', hatColor: '#f0bf45', extras: ['cape'], extraColor: '#b3203a', eyes: '#b5721d', eyeStyle: 'soft', beard: 'goatee',
  }),
  A('luna', 'Luna', true, '#9d7bff', 'spin', 1.1, 1.2, {
    shell: '#c3c8ec', joints: '#5b49b8', metal: 0.35, build: 'slim', top: '#2c2160', sleeve: 1, legs: '#2c2160', legLength: 1, boots: '#bfc7ea', bootHeight: 0.8, trim: '#b9a6ff', pattern: 'circuit', accent: '#8f7bff',
    hair: 'long', hairColor: '#cfd3f2', hairTip: '#8a6bff', hat: 'tiara', hatColor: '#e4e8ff', extras: ['gown'], extraColor: '#3b2c86', eyes: '#8a5cff', eyeStyle: 'cat', lips: '#a86bff',
  }),
  A('ace', 'Ace', false, '#d8dce6', 'spin', 1.15, 0.85, {
    shell: '#e8bd98', joints: '#b3122d', build: 'strong', top: '#15161c', sleeve: 1, gloves: '#ffffff', legs: '#15161c', legLength: 1, boots: '#0b0b0f', bootHeight: 0.05, belt: '#b3122d', trim: '#c9ccd6', shirt: '#ffffff', accent: '#b3122d',
    hair: 'crop', hairColor: '#17171d', hat: 'fedora', hatColor: '#1b1c24', extras: ['bowtie', 'tails'], extraColor: '#c3142f', eyes: '#c22a3c', eyeStyle: 'diamond', beard: 'moustache',
  }),
  A('ruby', 'Ruby', true, '#e0364f', 'jump', 1.25, 1.25, {
    shell: '#f2c0a4', joints: '#8d1530', build: 'soft', top: '#fbf3ea', sleeve: 1, legs: '#20222c', legLength: 0.95, boots: '#d2213e', bootHeight: 0.25, belt: '#20222c', trim: '#d2213e', pattern: 'stripes', accent: '#d2213e',
    hair: 'bob', hairColor: '#8e1026', hat: 'beret', hatColor: '#d2213e', extras: ['scarf'], extraColor: '#d2213e', eyes: '#3f8f5c', eyeStyle: 'cat', lips: '#e3173a',
  }),
  A('duke', 'Duke', false, '#c98744', 'pump', 1.1, 0.65, {
    shell: '#d9a273', joints: '#5b3a1e', build: 'broad', top: '#a8482c', sleeve: 1, legs: '#35507e', legLength: 1, boots: '#6d3f1c', bootHeight: 0.75, belt: '#d7a63f', trim: '#e8c27a', pattern: 'zigzag', accent: '#e8c27a',
    hair: 'crop', hairColor: '#6b3f1d', hat: 'cowboy', hatColor: '#9a6434', extras: ['scarf'], extraColor: '#d23b33', eyes: '#8a5a2a', eyeStyle: 'soft', beard: 'handlebar',
  }),
  A('kira', 'Kira', true, '#ff4fa8', 'jump', 1.1, 1.5, {
    shell: '#fbd9e6', joints: '#ff4fa8', build: 'slim', top: '#1b1730', sleeve: 0.45, gloves: '#ff4fa8', legs: '#1b1730', legLength: 0.35, boots: '#ff4fa8', bootHeight: 0.95, trim: '#31f0ff', pattern: 'circuit', accent: '#31f0ff',
    hair: 'buns', hairColor: '#ff62b4', hairTip: '#7c5cff', extras: ['skirt'], extraColor: '#7c3cff', eyes: '#31f0ff', eyeStyle: 'round', lips: '#ff4fa8',
  }),
  A('ziggy', 'Ziggy', false, '#8b4be0', 'disco', 1.4, 0.95, {
    shell: '#7c4a2c', joints: '#d9a62e', build: 'lean', top: '#6a26c9', sleeve: 1, legs: '#6a26c9', legLength: 1, boots: '#f5f0ff', bootHeight: 0.1, belt: '#ffce3a', trim: '#ffce3a', shirt: '#ff9a3c', pattern: 'sequins', accent: '#c79bff',
    hair: 'afro', hairColor: '#24140e', extras: ['medallion', 'shades'], extraColor: '#ffce3a', eyes: '#7a4a1e', eyeStyle: 'soft', beard: 'moustache',
  }),
  A('maya', 'Maya', true, '#ff8a4c', 'disco', 1.3, 1.1, {
    shell: '#8a5233', joints: '#f0a63a', build: 'soft', top: '#ff7a3d', sleeve: 0, legs: '#f7c948', legLength: 0.95, boots: '#e2533b', bootHeight: 0.1, belt: '#1fb6a6', trim: '#ffe08a', pattern: 'zigzag', accent: '#1fb6a6',
    hair: 'afro', hairColor: '#2b1710', hat: 'headband', hatColor: '#1fb6a6', extras: ['earrings', 'pearls'], extraColor: '#f6c544', eyes: '#c8862a', eyeStyle: 'soft', lips: '#c9304a',
  }),
  A('turbo', 'Turbo', false, '#2f8dff', 'jump', 0.9, 1, {
    shell: '#c4d6ee', joints: '#1a2f5c', build: 'strong', top: '#1f6fe5', sleeve: 1, gloves: '#12203d', legs: '#1f6fe5', legLength: 1, boots: '#ffffff', bootHeight: 0.35, belt: '#12203d', trim: '#ffe14a', pattern: 'sash', accent: '#ffffff',
    hair: 'spikes', hairColor: '#f2f6ff', hairTip: '#2f8dff', extras: ['shades'], extraColor: '#ff7a1f', eyes: '#58c8ff', eyeStyle: 'bar',
  }),
  A('coco', 'Coco', true, '#d9b8a0', 'spin', 1.2, 1.15, {
    shell: '#eebf9f', joints: '#2a2326', build: 'slim', top: '#17151a', sleeve: 0, gloves: '#17151a', legs: '#17151a', legLength: 0.1, boots: '#0d0c10', bootHeight: 0.05, trim: '#e9ddcf', accent: '#e9ddcf',
    hair: 'topbun', hairColor: '#3b2219', hat: 'tiara', hatColor: '#f4efe6', extras: ['pearls', 'gown', 'earrings'], extraColor: '#17151a', eyes: '#9a5a2c', eyeStyle: 'cat', lips: '#c4122f',
  }),
  A('kenzo', 'Kenzo', false, '#2aa6a0', 'pump', 0.7, 0.75, {
    shell: '#e8bd8e', joints: '#14343a', build: 'strong', top: '#12343c', sleeve: 0.7, gloves: '#0c2227', legs: '#0f2a31', legLength: 1, boots: '#0c2227', bootHeight: 0.6, belt: '#d8452f', trim: '#4fe0d2', shirt: '#e8efe9', accent: '#4fe0d2',
    hair: 'topknot', hairColor: '#15151b', hat: 'headband', hatColor: '#d8452f', extras: ['tails'], extraColor: '#174651', eyes: '#4fe0d2', eyeStyle: 'bar', beard: 'goatee',
  }),
  A('jade', 'Jade', true, '#35c57a', 'jump', 1, 1.2, {
    shell: '#bfe8cb', joints: '#0f6b45', build: 'soft', top: '#12915a', sleeve: 0.35, gloves: '#e9c45a', legs: '#0d4030', legLength: 1, boots: '#e9c45a', bootHeight: 0.4, belt: '#e9c45a', trim: '#b9ffd6', pattern: 'sash', accent: '#e9c45a',
    hair: 'ponytail', hairColor: '#0e2f25', hairTip: '#35c57a', extras: ['flower'], extraColor: '#ffb7d0', eyes: '#27a567', eyeStyle: 'cat', lips: '#d6506f',
  }),
  A('bolt', 'Bolt', false, '#e6e23a', 'jump', 1, 0.9, {
    shell: '#23252d', joints: '#e6e23a', metal: 0.5, build: 'strong', top: '#2c2f39', sleeve: 0, gloves: '#e6e23a', legs: '#1a1c23', legLength: 1, boots: '#e6e23a', bootHeight: 0.45, belt: '#9aa0ae', trim: '#f2ff3a', pattern: 'circuit', accent: '#f2ff3a',
    hair: 'mohawk', hairColor: '#e6ff2e', hairTip: '#ff4d2e', eyes: '#f2ff3a', glass: true, eyeStyle: 'bar', beard: 'stubble',
  }),
  A('nova', 'Nova', true, '#ff7b2e', 'pump', 0.9, 1.2, {
    shell: '#f4c5a6', joints: '#e8641b', build: 'soft', top: '#f3f5f8', sleeve: 1, gloves: '#e8641b', legs: '#f3f5f8', legLength: 1, boots: '#e8641b', bootHeight: 0.5, belt: '#39424f', trim: '#ff8a3d', pattern: 'sash', accent: '#ff8a3d',
    hair: 'pixie', hairColor: '#d3541c', hat: 'space', hatColor: '#f3f5f8', extras: ['pack'], extraColor: '#dfe4ea', eyes: '#6fd6ff', eyeStyle: 'round', lips: '#e76a5e',
  }),
  A('milo', 'Milo', false, '#4ec94a', 'disco', 1.2, 1.05, {
    shell: '#c98f62', joints: '#2c5c2a', build: 'lean', top: '#3fae3c', sleeve: 0.95, legs: '#3b3f4b', legLength: 0.55, boots: '#ffffff', bootHeight: 0.12, trim: '#eaffdf', shirt: '#ffffff', accent: '#eaffdf',
    hair: 'curls', hairColor: '#2e1b12', hat: 'headphones', hatColor: '#ff5a3c', eyes: '#4fb53c', eyeStyle: 'round',
  }),
  A('regina', 'Regina', true, '#2f59d9', 'spin', 1.15, 1.05, {
    shell: '#7a4a30', joints: '#d3a437', build: 'soft', top: '#1c3fae', sleeve: 1, legs: '#1c3fae', legLength: 1, boots: '#d9aa3c', bootHeight: 0.1, belt: '#e9bd4c', trim: '#ffdc7a', pattern: 'dots', accent: '#ffdc7a',
    hair: 'braids', hairColor: '#1d110c', hairTip: '#d9aa3c', hat: 'crown', hatColor: '#f0bf45', extras: ['gown', 'cape', 'earrings'], extraColor: '#1c3fae', eyes: '#d99a2e', eyeStyle: 'soft', lips: '#a3183f',
  }),
  A('marin', 'Marin', false, '#3a6ea8', 'disco', 1, 0.8, {
    shell: '#e6b189', joints: '#173a63', build: 'broad', top: '#f7fafc', sleeve: 0.95, legs: '#17375e', legLength: 1, boots: '#101a28', bootHeight: 0.1, belt: '#d7a63f', trim: '#17375e', pattern: 'stripes', accent: '#23548c',
    hair: 'crop', hairColor: '#e9e4da', hat: 'sailor', hatColor: '#ffffff', extras: ['scarf'], extraColor: '#c9302f', eyes: '#7cc4ff', eyeStyle: 'soft', beard: 'moustache',
  }),
  A('pixel', 'Pixel', true, '#27c7d9', 'disco', 1, 1.4, {
    shell: '#a9e6ea', joints: '#0f7f95', metal: 0.25, build: 'slim', top: '#ffffff', sleeve: 0.95, gloves: '#0f2c38', legs: '#0f2c38', legLength: 1, boots: '#27c7d9', bootHeight: 0.35, belt: '#ff5fa2', trim: '#27c7d9', pattern: 'dots', accent: '#27c7d9',
    hair: 'bob', hairColor: '#19b3c7', hairTip: '#b7fff6', hat: 'cat', hatColor: '#ff5fa2', extras: ['roundGlasses'], extraColor: '#ff5fa2', eyes: '#0ff0ff', eyeStyle: 'round', lips: '#ff5fa2',
  }),
  A('gusto', 'Gusto', false, '#f0ece2', 'pump', 1.3, 0.8, {
    shell: '#e9b78f', joints: '#a33226', build: 'broad', top: '#ffffff', sleeve: 1, legs: '#3a3d46', legLength: 1, boots: '#1c1d22', bootHeight: 0.05, belt: '#c4392b', trim: '#c4392b', pattern: 'dots', accent: '#c9ccd2',
    hair: 'quiff', hairColor: '#241713', hat: 'toque', hatColor: '#ffffff', extras: ['scarf'], extraColor: '#c4392b', eyes: '#8a4a26', eyeStyle: 'soft', beard: 'handlebar',
  }),
];

const BY_ID = new Map(AVATARS.map((a) => [a.id, a]));

/** Skin colours to choose from, light to dark. */
export const SKINS = ['#f7d9c4', '#f0c4a4', '#e3b48c', '#cf9a6e', '#b57b50', '#965c3a', '#734428', '#4f2c1a'];
/** Everyone's own skin colour. */
const NATURAL: Record<string, number> = {
  stella: 1, rex: 2, luna: 0, ace: 1, ruby: 0, duke: 3, kira: 1, ziggy: 6, maya: 5, turbo: 1,
  coco: 2, kenzo: 2, jade: 3, bolt: 7, nova: 1, milo: 4, regina: 6, marin: 2, pixel: 3, gusto: 2,
};
/** A choice travels as one word: "stella", or "stella-5" with another skin colour. */
const read = (word: unknown): [AvatarDef, number] | null => {
  const m = typeof word === 'string' ? /^([a-z]+)(?:-([0-7]))?$/.exec(word) : null, def = m && BY_ID.get(m[1]!);
  return def ? [def, m[2] ? +m[2] : NATURAL[def.id]!] : null;
};
export const isAvatar = (word: unknown): word is string => !!read(word);
export const avatarDef = (word: string | undefined): AvatarDef | undefined => read(word)?.[0];
export const skinOf = (word: string | undefined): number => read(word)?.[1] ?? 1;
/** the shortest word for this choice */
export const avatarWord = (word: string, skin = skinOf(word)): string => {
  const id = read(word)?.[0].id ?? word;
  return NATURAL[id] === skin ? id : `${id}-${skin}`;
};
