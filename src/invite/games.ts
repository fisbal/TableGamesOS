/** The games as the invitation shows them. Names are written here so that this page stays light: games.test.ts keeps them equal to the real ones. */
export interface InviteGame { id: string; en: string; fr: string; solo?: boolean }
const G = (id: string, en: string, fr = en): InviteGame => ({ id, en, fr });
const S = (id: string, en: string, fr = en): InviteGame => ({ id, en, fr, solo: true });

export const INVITE_GAMES: InviteGame[] = [
  G('surpass', 'Surpass'),
  G('jokero', 'Jokero'),
  G('finalo', 'Finalo'),
  G('trento', 'Trento'),
  G('gribouille', 'Gribouille'),
  G('chevaux', 'Little Horses', 'Petits Chevaux'),
  G('cascade', 'Cascade'),
  G('greedy', 'Greedy'),
  G('lettra', 'Lettra'),
  G('chess', 'Chess 3D', 'Échecs 3D'),
  G('checkers', 'Checkers 3D', 'Dames 3D'),
  G('loto', 'Loto'),
  S('klondike', 'Solitaire'),
  S('mahjong', 'Mahjong Solo'),
  S('spider', 'Spider'),
  S('sudoku', 'Sudoku'),
  S('blocks', 'Wood Blocks', 'Blocs de bois'),
];
