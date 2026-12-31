import type { IconPickerConfig } from '@features/inputs/configs';
import type { Player } from '@sim/player/player';

/**
 * Whether the input counts something rather than having levels, such as Innervates or Mana Tide Totems: one with no cap
 * (`states` 0), or capped at `states - 1` with neither spell ranks nor improving talents behind its higher levels.
 */
export const isCount = (config: IconPickerConfig<Player<any>, any>): boolean =>
	config.states === 0 || (config.states > 2 && !config.rankLabels && config.improvedId == null);

/** Whether the input has levels to pick from besides off: its spell ranks, or what its talents or items add. */
export const hasLevels = (config: IconPickerConfig<Player<any>, any>): boolean => config.states > 2 && !isCount(config);

/** Whether a count goes too high to step to with − and +, such as a Shadow Priest's DPS. */
export const isTypedCount = (config: IconPickerConfig<Player<any>, any>): boolean => isCount(config) && (countCap(config) ?? 0) > 100;

/** The most a count goes up to, or undefined when it has no cap. */
export const countCap = (config: IconPickerConfig<Player<any>, any>): number | undefined => (config.states === 0 ? undefined : config.states - 1);
