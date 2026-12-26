/** The twenty painted people a player can choose from. Data only. Their pictures: src/client/ui/people (made by scripts/paint, see CLAUDE.md). */

export type Dance = 'pump' | 'spin' | 'disco' | 'jump';

export interface AvatarDef {
  /** also the name of the pictures; never change one, saved choices use it */
  id: string;
  name: string;
  /** how they talk about themselves: "la meilleure" / "le meilleur" */
  she: boolean;
  /** the colour behind them */
  color: string;
  dance: Dance;
  /** voice pitch */
  pitch: number;
}

const A = (id: string, name: string, she: boolean, color: string, dance: Dance, pitch: number): AvatarDef => ({ id, name, she, color, dance, pitch });

export const AVATARS: AvatarDef[] = [
  A('luna', 'Luna', true, '#9d7bff', 'spin', 1.2),
  A('rex', 'Rex', false, '#c43b4e', 'pump', 0.8),
  A('coco', 'Coco', true, '#e08a9a', 'spin', 1.15),
  A('ace', 'Ace', false, '#4f8fe0', 'spin', 0.85),
  A('ruby', 'Ruby', true, '#e0364f', 'jump', 1.2),
  A('milo', 'Milo', false, '#d99a3a', 'disco', 0.9),
  A('maya', 'Maya', true, '#ff8a4c', 'disco', 1.1),
  A('ziggy', 'Ziggy', false, '#8b4be0', 'disco', 0.9),
  A('kira', 'Kira', true, '#ff4fa8', 'jump', 1.35),
  A('kenzo', 'Kenzo', false, '#2aa6a0', 'pump', 0.95),
  A('jade', 'Jade', true, '#35c57a', 'jump', 1.2),
  A('gusto', 'Gusto', false, '#e2674a', 'pump', 0.8),
  A('nova', 'Nova', true, '#3fa7c9', 'pump', 1.2),
  A('duke', 'Duke', false, '#5c8a3c', 'pump', 0.75),
  A('regina', 'Regina', true, '#2f59d9', 'spin', 0.95),
  A('marin', 'Marin', false, '#3a6ea8', 'disco', 0.65),
  A('stella', 'Stella', true, '#d977d0', 'spin', 1.3),
  A('turbo', 'Theo', false, '#2f8dff', 'jump', 1),
  A('pixel', 'Pia', true, '#27c7d9', 'disco', 1.15),
  A('bolt', 'Bolt', false, '#e0b43a', 'jump', 0.7),
];

const BY_ID = new Map(AVATARS.map((a) => [a.id, a]));

/** Older versions send "stella-5", with a skin colour behind the name: still the same person. */
const read = (word: unknown) => {
  const m = typeof word === 'string' ? /^([a-z]+)(?:-[0-7])?$/.exec(word) : null;
  return m ? BY_ID.get(m[1]!) : undefined;
};
export const isAvatar = (word: unknown): word is string => !!read(word);
export const avatarDef = (word: string | undefined): AvatarDef | undefined => read(word);
