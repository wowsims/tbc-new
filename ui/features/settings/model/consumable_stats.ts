import { PseudoStat, Stat } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import i18n from '@i18n/config';
import { translatePseudoStat, translateStat } from '@i18n/localization';
import { Database } from '@sim/proto/database';
import { signedStatAmount } from '@sim/proto/stats';
import { consumableRestores, consumableStatCosts } from '@sim/settings/consumable_restores';
import type { ConsumableOrder } from '@sim/settings/consumables';

import { restoreText } from './consumable_restores';

interface StatAmount {
	stat: Stat | undefined;
	name: string;
	/** Signed, as "+35" or "+2%". */
	amount: string;
}

// Each resistance by the key of its short name, "Frost Res", which keeps a list's line short.
const RESISTANCE_KEYS = new Map<Stat, string>([
	[Stat.StatArcaneResistance, 'arcane'],
	[Stat.StatFireResistance, 'fire'],
	[Stat.StatFrostResistance, 'frost'],
	[Stat.StatNatureResistance, 'nature'],
	[Stat.StatShadowResistance, 'shadow'],
]);
const RESISTANCES = [...RESISTANCE_KEYS.keys()];
const ATTRIBUTES = [Stat.StatStrength, Stat.StatAgility, Stat.StatStamina, Stat.StatIntellect, Stat.StatSpirit];
const resistanceName = (key: string) => i18n.t(`settings_tab.rows.resistances.${key}`);

// The hit, crit and haste ratings go by the names the character stats panel has for them, without "Rating".
const RATING_NAMES = new Map<Stat, PseudoStat>([
	[Stat.StatMeleeHitRating, PseudoStat.PseudoStatMeleeHitPercent],
	[Stat.StatMeleeCritRating, PseudoStat.PseudoStatMeleeCritPercent],
	[Stat.StatMeleeHasteRating, PseudoStat.PseudoStatMeleeHastePercent],
	[Stat.StatSpellHitRating, PseudoStat.PseudoStatSpellHitPercent],
	[Stat.StatSpellCritRating, PseudoStat.PseudoStatSpellCritPercent],
	[Stat.StatSpellHasteRating, PseudoStat.PseudoStatSpellHastePercent],
]);

const statName = (stat: Stat): string => {
	const resistance = RESISTANCE_KEYS.get(stat);
	if (resistance) return resistanceName(resistance);
	const rating = RATING_NAMES.get(stat);
	return rating === undefined ? translateStat(stat) : translatePseudoStat(rating);
};

// A rating is a whole number in the game. One with a fraction is a percent that the database turned into a rating.
const statAmount = (stat: Stat, value: number): StatAmount => ({
	stat,
	name: statName(stat),
	amount: Number.isInteger(value) ? `${value > 0 ? '+' : ''}${value}` : signedStatAmount(stat, value),
});

// The stats of `group` as one amount named `name` where it holds as much of each.
const foldGroup = (amounts: Array<StatAmount>, group: ReadonlyArray<Stat>, name: string): Array<StatAmount> => {
	const inGroup = (entry: StatAmount) => entry.stat !== undefined && group.includes(entry.stat);
	const members = amounts.filter(inGroup);
	if (members.length !== group.length || members.some(({ amount }) => amount !== members[0].amount)) return amounts;
	const rest = amounts.filter(entry => !inGroup(entry));
	rest.splice(amounts.findIndex(inGroup), 0, { stat: undefined, name, amount: members[0].amount });
	return rest;
};

// The amounts as a list reads them: ranged attack power equal to the attack power beside it says nothing more, and equal
// spell damage and healing, five attributes or five resistances read as one.
const folded = (amounts: Array<StatAmount>): Array<StatAmount> => {
	const attackPower = amounts.find(({ stat }) => stat === Stat.StatAttackPower)?.amount;
	const out = amounts.filter(({ stat, amount }) => stat !== Stat.StatRangedAttackPower || amount !== attackPower);
	const groups: Array<[ReadonlyArray<Stat>, string]> = [
		[[Stat.StatHealingPower, Stat.StatSpellDamage], i18n.t('settings_tab.rows.damage_and_healing')],
		[ATTRIBUTES, i18n.t('settings_tab.rows.all_stats')],
		[RESISTANCES, resistanceName('all')],
	];
	return groups.reduce((amounts, [group, name]) => foldGroup(amounts, group, name), out);
};

/** One stat a consumable gives, such as "+35 Agility", and whether it applies against the encounter's target. */
interface StatPart {
	text: string;
	active: boolean;
}

const partsOf = (stats: ReadonlyArray<readonly [Stat, number]>, active: boolean): Array<StatPart> =>
	folded(stats.filter(([, value]) => value !== 0).map(([stat, value]) => statAmount(stat, value))).map(({ amount, name }) => ({
		text: i18n.t('settings_tab.rows.stat', { amount, stat: name }),
		active,
	}));

const byStat = (stats: ReadonlyArray<number>) => stats.map((value, stat) => [stat as Stat, value] as const);

// What a stone, an oil or an imbue gives through the enchant it puts on the weapon.
const enchantParts = ({ temporaryEnchant }: Consumable): Array<StatPart> => [
	...partsOf(byStat(temporaryEnchant?.stats ?? []), true),
	...(temporaryEnchant?.weaponDamage ? [{ text: i18n.t('settings_tab.rows.weapon_damage', { amount: temporaryEnchant.weaponDamage }), active: true }] : []),
];

// Consecrated Sharpening Stone's spell carries 108 attack power, where its tooltip and the sim have 100
// (sim/common/tbc/consumables.go).
const CONSECRATED_SHARPENING_STONE = 23122;

/**
 * What the consumable with this id gives, after its name: its stats and its weapon enchant's, then those it gives only
 * against some mob types, inactive unless the encounter's first target is of one, as the pickers rank them, then what it
 * restores, such as a healthstone's health, and the stats it takes, such as a Fel Mana Potion's. Undefined for an id that is no consumable or one that gives nothing the
 * database states, such as a poison's damage.
 */
export const consumableStats = (value: unknown, { mobType }: Pick<ConsumableOrder, 'mobType'>): Array<StatPart> | undefined => {
	const consumable = typeof value === 'number' && value ? Database.getSync().getConsumable(value) : undefined;
	if (!consumable) return undefined;
	const against = (amount: number) => (consumable.id === CONSECRATED_SHARPENING_STONE ? 100 : amount);
	const parts = [
		...partsOf(byStat(consumable.stats), true),
		...enchantParts(consumable),
		...consumable.mobTypeStats.flatMap(({ mobTypes, stats }) =>
			partsOf(
				Object.entries(stats).map(([stat, amount]) => [Number(stat) as Stat, against(amount)] as const),
				mobType !== undefined && mobTypes.includes(mobType),
			),
		),
		...consumableRestores(consumable).map(restore => ({ text: restoreText(restore), active: true })),
		...partsOf(byStat(consumableStatCosts(consumable).asProtoArray()), true),
	];
	return parts.length ? parts : undefined;
};
