import { cascadeStrings } from './cascade/strings';
import { greedyStrings } from './greedy/strings';
import { lettraStrings } from './lettra/strings';
import { chessStrings } from './chess/strings';
import { checkersStrings } from './checkers/strings';
import { surpassStrings } from './surpass/strings';

/** Per-game strings, looked up as "<gameId>.<key>". */
export const GAME_STRINGS: Record<string, { en: Record<string, string>; fr: Record<string, string> }> = {
  cascade: cascadeStrings,
  greedy: greedyStrings,
  lettra: lettraStrings,
  chess: chessStrings,
  checkers: checkersStrings,
  surpass: surpassStrings,
};
