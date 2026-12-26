import { MobType, MobTypeStats, Stat } from '@generated/proto/common';

const slayer = (damage: number, mobType: MobType): MobTypeStats =>
	MobTypeStats.create({ mobTypes: [mobType], stats: { [Stat.StatSpellDamage]: damage, [Stat.StatPhysicalDamage]: damage } });

/** The stats of the slayer enchants by effect id, which the database leaves out. `sim/common/tbc/enchants.go` registers the same ones. */
export const SLAYER_ENCHANT_STATS: ReadonlyMap<number, MobTypeStats> = new Map([
	[249, slayer(2, MobType.MobTypeBeast)],
	[853, slayer(6, MobType.MobTypeBeast)],
	[854, slayer(6, MobType.MobTypeElemental)],
]);
