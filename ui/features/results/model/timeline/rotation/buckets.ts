import { APLActionItemSwap_SwapSet } from '@generated/proto/apl';
import { OtherAction } from '@generated/proto/common';
import { ResourceType } from '@generated/proto/spell';
import { ActionId } from '@sim/proto/action_id';
import type { AuraUptimeLog, CastLog } from '@sim/proto/combat_log';
import type { UnitMetrics } from '@sim/proto/sim_result';

import { actionCategory } from './categories';
import type { SectionId } from './types';

export const ROW_KEY_SEPARATOR = '\0';

export const ORDERED_RESOURCE_TYPES: Array<ResourceType> = [
	ResourceType.ResourceTypeHealth,
	ResourceType.ResourceTypeMana,
	ResourceType.ResourceTypeEnergy,
	ResourceType.ResourceTypeRage,
	ResourceType.ResourceTypeComboPoints,
	ResourceType.ResourceTypeFocus,
	ResourceType.ResourceTypeGenericResource,
];

export const PERCENTAGE_RESOURCES: Array<ResourceType> = [ResourceType.ResourceTypeHealth, ResourceType.ResourceTypeMana];

// Resources whose row draws the level as a bar instead of a number per slice.
export const FILL_RESOURCES: Array<ResourceType> = [ResourceType.ResourceTypeEnergy, ResourceType.ResourceTypeFocus];

export const AURA_AS_RESOURCE: ActionId[] = [
	// Item Swap
	ActionId.fromOtherId(OtherAction.OtherActionItemSwap, APLActionItemSwap_SwapSet.Main),
	ActionId.fromOtherId(OtherAction.OtherActionItemSwap, APLActionItemSwap_SwapSet.Swap1),
];
// Finishers log each cast under its combo points as the tag.
export const IDS_TO_GROUP_FOR_ROTATION: Array<number> = [
	6774, // Rogue - Slice and Dice
	26865, // Rogue - Eviscerate
	26867, // Rogue - Rupture
	26866, // Rogue - Expose Armor
	32645, // Rogue - Envenom
];

// An aura left off the timeline while another aura, which is up over the same time, has its row. It
// keeps a row of its own when that aura never shows up.
const AURAS_SHOWN_BY = new Map<string, string>([
	// The party's Windfury Totem standing, shown by the effect that rolls its proc.
	[ActionId.fromSpellId(25587, 0, -1).equalityKey(), ActionId.fromSpellId(25580, 0, -1).equalityKey()],
]);

export function makeRowKey(section: SectionId, kind: string, bucketKey: string): string {
	return [section, kind, bucketKey].join(ROW_KEY_SEPARATOR);
}

export function actionBucketKey(actionId: ActionId): string {
	return IDS_TO_GROUP_FOR_ROTATION.includes(actionId.spellId) ? actionId.equalityKeyIgnoringTag() : actionId.equalityKey();
}

export function resourceBucketKey(resourceType: ResourceType): string {
	return `resource:${resourceType}`;
}

function compareNames(a: string, b: string): number {
	if (a < b) {
		return -1;
	} else if (b < a) {
		return 1;
	} else {
		return 0;
	}
}

function groupBy<T>(values: ReadonlyArray<T>, key: (value: T) => string): Array<Array<T>> {
	const groups = new Map<string, Array<T>>();
	for (const value of values) {
		const groupKey = key(value);
		const group = groups.get(groupKey);
		if (group) {
			group.push(value);
		} else {
			groups.set(groupKey, [value]);
		}
	}
	return [...groups.values()];
}

export function groupedAurasByAbility(auraUptimeLogs: ReadonlyArray<AuraUptimeLog>): Array<Array<AuraUptimeLog>> {
	const aurasByAbility = groupBy(auraUptimeLogs, log => log.actionId!.equalityKey());
	const byKey = new Map(aurasByAbility.map(logs => [logs[0].actionId!.equalityKey(), logs]));
	AURAS_SHOWN_BY.forEach((shownByKey, key) => {
		const logs = byKey.get(key);
		if (!byKey.has(shownByKey) || !logs) return;
		aurasByAbility.splice(aurasByAbility.indexOf(logs), 1);
	});
	aurasByAbility.sort((a, b) => compareNames(a[0].actionId!.name, b[0].actionId!.name));
	return aurasByAbility;
}

export function sortedCastsByAbility(unit: UnitMetrics): Array<Array<CastLog>> {
	const meleeActionKeys = new Set(unit.getMeleeActions().map(action => action.actionId.equalityKey()));
	const spellActionKeys = new Set(unit.getSpellActions().map(action => action.actionId.equalityKey()));

	const castsByAbility = groupBy(unit.castLogs, log => actionBucketKey(log.actionId!));

	const categories = new Map<Array<CastLog>, number>();
	castsByAbility.forEach(casts => categories.set(casts, actionCategory(casts[0].actionId!, meleeActionKeys, spellActionKeys)));

	castsByAbility.sort((a, b) => {
		const categoryA = categories.get(a)!;
		const categoryB = categories.get(b)!;
		if (categoryA != categoryB) {
			return categoryA - categoryB;
		} else if (a[0].actionId!.anyId() == b[0].actionId!.anyId()) {
			return a[0].actionId!.tag - b[0].actionId!.tag;
		} else {
			return compareNames(a[0].actionId!.name, b[0].actionId!.name);
		}
	});

	return castsByAbility;
}
