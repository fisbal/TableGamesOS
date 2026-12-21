import { cascadeStrings } from './cascade/strings';
import { greedyStrings } from './greedy/strings';
import { chessStrings } from './chess/strings';
import { checkersStrings } from './checkers/strings';

/** Per-game strings, looked up as "<gameId>.<key>". */
export const GAME_STRINGS: Record<string, { en: Record<string, string>; fr: Record<string, string> }> = {
  cascade: cascadeStrings,
  greedy: greedyStrings,
  chess: chessStrings,
  checkers: checkersStrings,
};
