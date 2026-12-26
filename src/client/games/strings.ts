import { cascadeStrings } from './cascade/strings';
import { greedyStrings } from './greedy/strings';
import { lettraStrings } from './lettra/strings';
import { chessStrings } from './chess/strings';
import { checkersStrings } from './checkers/strings';
import { surpassStrings } from './surpass/strings';
import { jokeroStrings } from './jokero/strings';
import { finaloStrings } from './finalo/strings';
import { trentoStrings } from './trento/strings';
import { gribouilleStrings } from './gribouille/strings';
import { chevauxStrings } from './chevaux/strings';
import { lotoStrings } from './loto/strings';
import { klondikeStrings } from './klondike/strings';
import { mahjongStrings } from './mahjong/strings';
import { spiderStrings } from './spider/strings';
import { sudokuStrings } from './sudoku/strings';
import { blocksStrings } from './blocks/strings';

/** Per-game strings, looked up as "<gameId>.<key>". */
export const GAME_STRINGS: Record<string, { en: Record<string, string>; fr: Record<string, string> }> = {
  cascade: cascadeStrings,
  greedy: greedyStrings,
  lettra: lettraStrings,
  chess: chessStrings,
  checkers: checkersStrings,
  surpass: surpassStrings,
  jokero: jokeroStrings,
  finalo: finaloStrings,
  trento: trentoStrings,
  gribouille: gribouilleStrings,
  chevaux: chevauxStrings,
  loto: lotoStrings,
  klondike: klondikeStrings,
  mahjong: mahjongStrings,
  spider: spiderStrings,
  sudoku: sudokuStrings,
  blocks: blocksStrings,
};
