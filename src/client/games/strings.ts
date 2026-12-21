import { cascadeStrings } from './cascade/strings';

/** Per-game strings, looked up as "<gameId>.<key>". */
export const GAME_STRINGS: Record<string, { en: Record<string, string>; fr: Record<string, string> }> = {
  cascade: cascadeStrings,
};
