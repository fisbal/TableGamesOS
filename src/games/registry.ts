import type { GameModule } from '../shared/types';
import { cascade } from './cascade/logic';
import { greedy } from './greedy/logic';
import { lettra } from './lettra/logic';
import { chess } from './chess/logic';
import { checkers } from './checkers/logic';
import { surpass } from './surpass/logic';

/** Server-side registry of every game. Add new games here. */
export const GAMES: Record<string, GameModule> = {
  [cascade.id]: cascade,
  [greedy.id]: greedy,
  [lettra.id]: lettra,
  [chess.id]: chess,
  [checkers.id]: checkers,
  [surpass.id]: surpass,
};
