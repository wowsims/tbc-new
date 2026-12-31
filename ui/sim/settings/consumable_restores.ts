// What a consumable restores, from the spell effects db.json carries for it. The pickers order by it, so it sits below the
// view layer.
import type { Consumable } from '@generated/proto/db';
import { ResourceType, type SpellEffect } from '@generated/proto/spell';

import { Database } from '../proto/database';
import { Stats } from '../proto/stats';

// The bars the sim keeps. A pet food states another.
const BARS = [ResourceType.ResourceTypeHealth, ResourceType.ResourceTypeMana, ResourceType.ResourceTypeRage, ResourceType.ResourceTypeEnergy];

// Thistle Tea's row states 100 energy, of which its tooltip takes 2 off for each level over 40, as the sim does
// (sim/common/shared/consumable_potion.go).
const THISTLE_TEA = 7676;
const THISTLE_TEA_ENERGY = 40;

// What a Demonic Rune deals to its user. The database holds only the mana it restores.
export const DEMONIC_RUNE = 12662;
export const DEMONIC_RUNE_COST = { min: 600, max: 1000 };

/** A resource a consumable restores or costs. */
export interface Restore {
	resource: ResourceType;
	min: number;
	max: number;
	/** How long it restores for, 0 for one that restores at once. */
	seconds: number;
	/** What the use costs, such as a Demonic Rune's health. */
	cost?: boolean;
}

const restoreOf = ({ miscValue0, minEffectSize, effectSpread, auraPeriodMs, durationMs }: SpellEffect): Restore | undefined => {
	const resource = miscValue0.oneofKind === 'resourceType' ? miscValue0.resourceType : ResourceType.ResourceTypeNone;
	if (!BARS.includes(resource)) return undefined;
	const ticks = auraPeriodMs ? durationMs / auraPeriodMs : 1;
	// The row holds rage in tenths, and its amount rolls from one above the base to the base and the spread.
	const scale = resource === ResourceType.ResourceTypeRage ? ticks / 10 : ticks;
	const amount = (roll: number) => Math.round((minEffectSize + roll) * scale);
	return { resource, min: amount(Math.min(1, effectSpread)), max: amount(effectSpread), seconds: auraPeriodMs ? durationMs / 1000 : 0 };
};

/** What the consumable's on-use restores, such as a healthstone's health or a potion's mana. */
export const consumableRestores = ({ id, effectIds }: Consumable): Array<Restore> => {
	const restores = effectIds.flatMap(effectId => {
		const effect = Database.getSync().getSpellEffect(effectId);
		return (effect && restoreOf(effect)) ?? [];
	});
	if (id === THISTLE_TEA) return restores.map(restore => ({ ...restore, min: THISTLE_TEA_ENERGY, max: THISTLE_TEA_ENERGY }));
	if (id === DEMONIC_RUNE) return [...restores, { resource: ResourceType.ResourceTypeHealth, ...DEMONIC_RUNE_COST, seconds: 0, cost: true }];
	return restores;
};

/** How much health, and how much of the power bars, the consumable restores on average. The mana counts where the player has any. */
export const restoredAmounts = (consumable: Consumable, mana: boolean): { health: number; power: number } => {
	const amounts = { health: 0, power: 0 };
	for (const { resource, min, max, cost } of consumableRestores(consumable)) {
		if (!cost && (mana || resource !== ResourceType.ResourceTypeMana))
			amounts[resource === ResourceType.ResourceTypeHealth ? 'health' : 'power'] += (min + max) / 2;
	}
	return amounts;
};

/** The stats the consumable takes while its effect lasts, such as a Fel Mana Potion's spell damage, all below 0. */
export const consumableStatCosts = ({ effectIds }: Consumable): Stats =>
	effectIds.reduce(
		(costs, id) =>
			costs.add(
				new Stats(
					Database.getSync()
						.getSpellEffect(id)
						?.stats.map(value => Math.min(0, value)),
				),
			),
		new Stats(),
	);
