import { Stat } from '@generated/proto/common';
import type { UIEnchant as Enchant } from '@generated/proto/ui';

import type { SpecConfigData } from '../player/player';

type EnchantRelevanceSpec = Pick<SpecConfigData<any>, 'epStats' | 'displayStats'>;

// Stamina is worth having to every spec, whatever it weighs. Boar's Speed lists nothing else.
const EVERY_SPEC_STATS: ReadonlyArray<Stat> = [Stat.StatStamina, Stat.StatHealth];

const RESISTANCES: ReadonlyArray<Stat> = [
	Stat.StatArcaneResistance,
	Stat.StatFireResistance,
	Stat.StatFrostResistance,
	Stat.StatNatureResistance,
	Stat.StatShadowResistance,
];

const relevantStatsOf = ({ epStats, displayStats = [] }: EnchantRelevanceSpec): Set<Stat> => {
	const stats = new Set([...epStats, ...EVERY_SPEC_STATS]);
	if (stats.has(Stat.StatAttackPower)) stats.add(Stat.StatPhysicalDamage);
	// A healer shows the resistances without weighing them, to plan resistance sets.
	const shown = displayStats.filter(stat => stat.isStat()).map(stat => stat.getStat());
	for (const stat of RESISTANCES) if (epStats.includes(Stat.StatStamina) || shown.includes(stat)) stats.add(stat);
	return stats;
};

const relevantStats = new WeakMap<EnchantRelevanceSpec, Set<Stat>>();

/** Whether an enchant does something for the spec. One that lists no stat, such as a proc, always counts. */
export const isEnchantRelevantFor = (enchant: Enchant, specConfig: EnchantRelevanceSpec): boolean => {
	const granted = enchant.stats.flatMap((value, stat) => (value ? [stat as Stat] : []));
	if (enchant.weaponDamage) granted.push(Stat.StatPhysicalDamage);
	if (!granted.length) return true;

	const stats = relevantStats.get(specConfig) ?? relevantStatsOf(specConfig);
	relevantStats.set(specConfig, stats);
	return granted.some(stat => stats.has(stat));
};
