/**
 * Dice that change when you play well. Everyone starts a game with white dice; good moves earn stars, and
 * enough stars bring the next dice. Gold is the last step: from then on, luck sometimes adds a die.
 */
export const TIERS = ['white', 'color', 'ice', 'fire', 'light', 'gold'] as const;
export type Tier = (typeof TIERS)[number];
export const GOLD_TIER = TIERS.length - 1;

/** `steps[i]` = stars needed for tier i + 1 */
export const tierOf = (stars: number | undefined, steps: readonly number[]) => steps.filter((s) => (stars ?? 0) >= s).length;
