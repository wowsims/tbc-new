import { HandType } from '@generated/proto/common';

import { getItem } from './items';
import { type PoolEntry, type SimSlotName, simSlotsForPoolSlot } from './pool';
import { SIM_ORDER, type SimItemSpec } from './slots';
import type { SpecId } from './types';

export type ItemEp = (itemId: number, slot: SimSlotName, randomSuffix?: number) => number;

const OFFHAND_INDEX = SIM_ORDER.indexOf('offhand');

function bestEpDelta(entry: PoolEntry, equipment: readonly SimItemSpec[], itemEp: ItemEp, spec?: SpecId): number {
	const wornEp = (slotName: SimSlotName, slotIndex: number): number => {
		const worn = equipment[slotIndex];
		return worn?.id === undefined ? 0 : itemEp(worn.id, slotName, worn.randomSuffix);
	};
	const twoHander = getItem(entry.itemId)?.handType === HandType.HandTypeTwoHand;
	let best: number | undefined;
	for (const slotName of simSlotsForPoolSlot(entry.slot, spec, entry.itemId)) {
		const slotIndex = SIM_ORDER.indexOf(slotName);
		if (slotIndex < 0) continue;
		let delta = itemEp(entry.itemId, slotName, entry.randomSuffix) - wornEp(slotName, slotIndex);
		if (twoHander && slotName === 'mainhand') {
			delta -= wornEp('offhand', OFFHAND_INDEX);
		}
		if (best === undefined || delta > best) best = delta;
	}
	return best ?? 0;
}

export function orderCandidatesByEp(candidates: readonly PoolEntry[], equipment: readonly SimItemSpec[], itemEp: ItemEp, spec?: SpecId): PoolEntry[] {
	const delta = new Map(candidates.map(c => [c, bestEpDelta(c, equipment, itemEp, spec)]));
	return [...candidates].sort((a, b) => {
		const deltaA = delta.get(a) ?? 0;
		const deltaB = delta.get(b) ?? 0;
		if (deltaA !== deltaB) return deltaB - deltaA;
		return a.itemId - b.itemId;
	});
}
