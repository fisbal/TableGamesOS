import type { GameModule } from '../shared/types';
import { cascade } from './cascade/logic';
import { greedy } from './greedy/logic';

/** Server-side registry of every game. Add new games here. */
export const GAMES: Record<string, GameModule> = {
  [cascade.id]: cascade,
  [greedy.id]: greedy,
};
