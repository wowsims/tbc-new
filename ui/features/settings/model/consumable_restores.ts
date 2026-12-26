import type { Consumable } from '@generated/proto/db';
import { ResourceType, type SpellEffect } from '@generated/proto/spell';
import i18n from '@i18n/config';
import { Database } from '@sim/proto/database';

const RESOURCES: Partial<Record<ResourceType, string>> = {
	[ResourceType.ResourceTypeHealth]: 'health',
	[ResourceType.ResourceTypeMana]: 'mana',
	[ResourceType.ResourceTypeRage]: 'rage',
	[ResourceType.ResourceTypeEnergy]: 'energy',
};

// Thistle Tea's row states 100 energy, of which its tooltip takes 2 off for each level over 40, as the sim does
// (sim/common/shared/consumable_potion.go).
const THISTLE_TEA = 7676;
const THISTLE_TEA_ENERGY = 40;

/** A resource a consumable restores. */
export interface Restore {
	resource: string;
	min: number;
	max: number;
	/** How long it restores for, 0 for one that restores at once. */
	seconds: number;
}

const restoreOf = ({ miscValue0, minEffectSize, effectSpread, auraPeriodMs, durationMs }: SpellEffect): Restore | undefined => {
	const resource = miscValue0.oneofKind === 'resourceType' ? RESOURCES[miscValue0.resourceType] : undefined;
	if (!resource) return undefined;
	const ticks = auraPeriodMs ? durationMs / auraPeriodMs : 1;
	// The row holds rage in tenths, and its amount rolls from one above the base to the base and the spread.
	const scale = resource === 'rage' ? ticks / 10 : ticks;
	const amount = (roll: number) => Math.round((minEffectSize + roll) * scale);
	return { resource, min: amount(Math.min(1, effectSpread)), max: amount(effectSpread), seconds: auraPeriodMs ? durationMs / 1000 : 0 };
};

/** What the consumable's on-use restores, such as a healthstone's health or a potion's mana. */
export const consumableRestores = ({ id, effectIds }: Consumable): Array<Restore> => {
	const restores = effectIds.flatMap(effectId => {
		const effect = Database.getSync().getSpellEffect(effectId);
		return (effect && restoreOf(effect)) ?? [];
	});
	return id === THISTLE_TEA ? restores.map(restore => ({ ...restore, min: THISTLE_TEA_ENERGY, max: THISTLE_TEA_ENERGY })) : restores;
};

/** A restore as a list reads it: "+1800 Health", "+1350–2250 Mana", or "+3200 Mana over 24 sec". */
export const restoreText = ({ resource, min, max, seconds }: Restore): string =>
	i18n.t(seconds ? 'settings_tab.rows.restore_over_time' : 'settings_tab.rows.restore', {
		amount: min === max ? min : `${min}–${max}`,
		resource: i18n.t(`settings_tab.rows.resources.${resource}`),
		seconds,
	});
