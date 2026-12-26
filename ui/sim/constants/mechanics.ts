import { CHARACTER_LEVEL, DEFENSE_RATING_PER_DEFENSE_LEVEL, MISS_DODGE_PARRY_BLOCK_CRIT_CHANCE_PER_DEFENSE } from './mechanics_auto_gen';

// The sim's own numbers, written from its Go constants by `make go-to-ts`.
export * from './mechanics_auto_gen';

export const BOSS_LEVEL = CHARACTER_LEVEL + 3;

/** The percent of miss, dodge, parry, block and crit immunity that defense rating gives, rounded as the sim does (`GetDefenseReduction`). */
export const defenseReduction = (defenseRating: number) =>
	Math.floor(defenseRating / DEFENSE_RATING_PER_DEFENSE_LEVEL + 1e-4) * MISS_DODGE_PARRY_BLOCK_CRIT_CHANCE_PER_DEFENSE;
