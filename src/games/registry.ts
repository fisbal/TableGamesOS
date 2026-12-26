import type { GameModule } from '../shared/types';
import { cascade } from './cascade/logic';
import { greedy } from './greedy/logic';
import { lettra } from './lettra/logic';
import { chess } from './chess/logic';
import { checkers } from './checkers/logic';
import { surpass } from './surpass/logic';
import { jokero } from './jokero/logic';
import { finalo } from './finalo/logic';
import { trento } from './trento/logic';
import { gribouille } from './gribouille/logic';
import { chevaux } from './chevaux/logic';
import { loto } from './loto/logic';
import { klondike } from './klondike/logic';
import { mahjong } from './mahjong/logic';
import { spider } from './spider/logic';
import { sudoku } from './sudoku/logic';
import { blocks } from './blocks/logic';

/** Server-side registry of every game. Add new games here. */
export const GAMES: Record<string, GameModule> = {
  [cascade.id]: cascade,
  [greedy.id]: greedy,
  [lettra.id]: lettra,
  [chess.id]: chess,
  [checkers.id]: checkers,
  [surpass.id]: surpass,
  [jokero.id]: jokero,
  [finalo.id]: finalo,
  [trento.id]: trento,
  [gribouille.id]: gribouille,
  [chevaux.id]: chevaux,
  [loto.id]: loto,
  [klondike.id]: klondike,
  [mahjong.id]: mahjong,
  [spider.id]: spider,
  [sudoku.id]: sudoku,
  [blocks.id]: blocks,
};
