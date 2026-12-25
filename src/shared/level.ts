import type { GameOptionDef } from './types';

/**
 * One difficulty scale for the whole platform. At a family table it sets how
 * well the robots play; in a one-player game it sets how hard the deal is.
 * The words are shared (i18n `level.*`); what a level changes in a one-player
 * game is explained by that game's own `level.<name>` strings.
 */
export const LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;
export type Level = (typeof LEVELS)[number];

export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);

/** Name of a level stored either as a name (one-player games) or as 1..3 (robots). */
export const levelName = (v: unknown): Level => (isLevel(v) ? v : (LEVELS[Number(v) - 1] ?? 'medium'));

const def = (choices: (string | number)[], value: string | number): GameOptionDef => ({
  key: 'level',
  label: 'level',
  choices: choices.map((v) => ({ value: v, label: 'level.' + levelName(v) })),
  default: value,
});

/** Robot strength, 1 to 3. Put it first in the options of every family game. */
export const robotLevel = def([1, 2, 3], 2);
/** Puzzle difficulty. Put it first in the options of every one-player game. */
export const puzzleLevel = def([...LEVELS], 'easy');

export const botLevel = (options: Record<string, string | number>): number => {
  const n = Number(options.level ?? 2);
  return n >= 1 && n <= 3 ? n : 2;
};
