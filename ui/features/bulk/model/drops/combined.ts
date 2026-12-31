import type { PrecisionMetric } from '@generated/proto/api';
import type { Faction, ItemSlot } from '@generated/proto/common';
import type { BulkDropsCombined, BulkRankedResult, BulkResults } from '@sim/bulk/types';
import type { Database } from '@sim/proto/database';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { getGearIdentityKey } from '@sim/proto/items';

import { baselineGap } from '../results/row_metrics';
import { hasPairedDiffToBaseline, pairedMargin95 } from '../results/tie_chains';
import type { CoreBulkSimResult } from '../run/core_sim';
import { dropsItemKey } from './items';
import { dropsRunGroups, type DropsSourceGroup } from './results';

export interface DropsCombinedSet {
	gear: Gear;
	/** Best gain first. */
	itemIds: number[];
	leftOutIds: number[];
}

// By item and random suffix, not enchant: without Enchanting the sim returns the rings without their enchants, so an
// untouched ring can differ from the worn one.
const slotItemKey = (gear: Gear, slot: ItemSlot): string => {
	const equipped = gear.getEquippedItem(slot);
	return equipped ? dropsItemKey(equipped.asSpec()) : '';
};
const changedSlots = (gear: Gear, current: Gear): ItemSlot[] => gear.getItemSlots().filter(slot => slotItemKey(gear, slot) !== slotItemKey(current, slot));

/**
 * The card's upgrades worn together, null when fewer than two fit. Each upgrade, largest gain first, takes its row with the
 * largest gain whose changed slots no earlier pick took. No item left in the set may be a copy of one of the row's
 * Unique-Equipped items, and no limit category may then hold more than one item. A row brings every slot it changed, so a
 * two-hander brings its empty off hand. The set starts from the first pick's gear, gems included, and the gem optimizer
 * gems it anew as one set.
 */
const dropsCombinedSet = (group: DropsSourceGroup, results: BulkResults): DropsCombinedSet | null => {
	const { currentGear } = results;
	let slots: Partial<Record<ItemSlot, EquippedItem | null>> | null = null;
	const taken = new Set<ItemSlot>();
	const itemIds: number[] = [];
	const leftOutIds: number[] = [];
	const fits = (row: BulkRankedResult, changed: readonly ItemSlot[]) => {
		if (!slots) return true;
		if (changed.some(slot => taken.has(slot))) return false;
		const kept = Object.entries(slots).flatMap(([slot, equipped]) => (equipped && !changed.includes(Number(slot)) ? [equipped.item] : []));
		const incoming = changed.flatMap(slot => row.gear.getEquippedItem(slot)?.item ?? []);
		const worn = [...kept, ...incoming];
		return incoming.every(
			item =>
				!kept.some(other => item.unique && other.id === item.id) &&
				(!item.limitCategory || worn.filter(other => other.limitCategory === item.limitCategory).length <= 1),
		);
	};
	for (const entry of group.items.filter(item => item.upgrade)) {
		const pick = entry.upgradeRows.map(row => ({ row, changed: changedSlots(row.gear, currentGear) })).find(({ row, changed }) => fits(row, changed));
		if (!pick) {
			leftOutIds.push(entry.itemId);
			continue;
		}
		slots ??= pick.row.gear.asMap();
		for (const slot of pick.changed) {
			slots[slot] = pick.row.gear.getEquippedItem(slot);
			taken.add(slot);
		}
		itemIds.push(entry.itemId);
	}
	return slots && itemIds.length > 1 ? { gear: new Gear(slots), itemIds, leftOutIds } : null;
};

/** By source card key, each card of a Drops run with more than one upgrade and a set of two or more, of the cards `dropsRunGroups` builds. */
export const dropsCombinedSets = (
	db: Database,
	results: BulkResults,
	runSources: readonly string[],
	runFaction: Faction,
	metric: PrecisionMetric,
): Map<string, DropsCombinedSet> => {
	const { cards } = dropsRunGroups(db, results, runSources, runFaction, metric);
	return new Map(
		cards.flatMap(group => {
			const set = group.upgrades > 1 ? dropsCombinedSet(group, results) : null;
			return set ? [[group.key, set] as const] : [];
		}),
	);
};

// By the key the request drops repeated candidates with, which leaves the gems out.
const setKey = ({ gear }: DropsCombinedSet): string => getGearIdentityKey(gear.asSpec());

/** The sets as the Combined gain request sends them, each gear once, since two cards can share a set. */
export const dropsCombinedCandidates = (sets: ReadonlyMap<string, DropsCombinedSet>): Gear[] => [
	...new Map([...sets.values()].map(set => [setKey(set), set.gear])).values(),
];

/**
 * By card key, each set's gain to the Combined gain request's own baseline, as its seed differs from the run's. A set's
 * row is the one of its candidate, since the gem optimizer changes the gear the sim returns. A set the stat constraints
 * left out has no row.
 */
export const dropsCombinedGains = (
	sets: ReadonlyMap<string, DropsCombinedSet>,
	result: CoreBulkSimResult,
	baselineGear: Gear,
): Map<string, BulkDropsCombined> => {
	const baseline = { gear: baselineGear, dpsMetrics: result.referenceDpsMetrics };
	const sent = [...new Set([...sets.values()].map(setKey))];
	const rows = new Map(result.topGearResults.map(row => [row.candidateIndex, row]));
	const combined = new Map<string, BulkDropsCombined>();
	for (const [groupKey, set] of sets) {
		const { itemIds, leftOutIds } = set;
		const row = rows.get(sent.indexOf(setKey(set)));
		if (!row) {
			if (result.skippedByConstraints) combined.set(groupKey, { itemIds, leftOutIds, gain: 0, margin: 0, baselineAvg: 0, failsConstraints: true });
			continue;
		}
		combined.set(groupKey, {
			itemIds,
			leftOutIds,
			gain: baselineGap(row, baseline),
			margin: hasPairedDiffToBaseline(row) ? pairedMargin95(row) : 0,
			baselineAvg: baseline.dpsMetrics.avg,
		});
	}
	return combined;
};
