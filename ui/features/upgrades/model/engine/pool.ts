import { HandType } from '@generated/proto/common';
import { PlayerSpecs } from '@sim/player/specs';

import { protoSpecFor } from '../spec_id';
import { getItem } from './items';
import type { SimOrderName } from './slots';
import type { SpecId } from './types';

export type ItemSlot =
	| 'head'
	| 'neck'
	| 'shoulder'
	| 'back'
	| 'chest'
	| 'wrist'
	| 'hands'
	| 'waist'
	| 'legs'
	| 'feet'
	| 'finger'
	| 'trinket'
	| 'weapon'
	| 'ranged';

export const ITEM_SOURCE_KINDS = ['raid', 'token', 'badge', 'crafted', 'rep', 'heroic', 'pvp', 'world', 'unknown'] as const;

export type ItemSourceKindName = (typeof ITEM_SOURCE_KINDS)[number];

export type ItemSource =
	| { kind: 'raid'; zone: string; boss?: string; heroic?: boolean }
	| {
			kind: 'token';
			zone: string;
			boss?: string;
			token: string;
			tokenId?: number;
	  }
	| { kind: 'badge'; cost: number }
	| { kind: 'crafted'; profession: string }
	| { kind: 'rep'; faction: string; standing: string }
	| { kind: 'heroic'; dungeon: string }
	| { kind: 'pvp'; via: 'arena' }
	| { kind: 'world' }
	| { kind: 'unknown' };

export type ItemSourceKind = ItemSource['kind'];

type Assert<_ extends true> = true;
type Extends<A, B> = [A] extends [B] ? true : false;
type _JsonCoversUnion = Assert<Extends<ItemSourceKind, ItemSourceKindName>>;
type _UnionCoversJson = Assert<Extends<ItemSourceKindName, ItemSourceKind>>;

export type PoolEntry = {
	itemId: number;
	name: string;
	randomSuffix?: number;
	slot: ItemSlot;
	phase: number;
	source: ItemSource;
	sources?: ItemSource[];
	bisTags?: Array<'BiS' | 'Alt' | 'Realistic'>;
	curatedSets?: string[];
	bisSets?: string[];
};

export function filterPoolByPhase(pool: readonly PoolEntry[], maxPhase: number): PoolEntry[] {
	return pool.filter(e => e.phase <= maxPhase);
}

export function sourceMatchesBoss(source: ItemSource, boss: string, zone: string | undefined): boolean {
	if (!('boss' in source) || source.boss !== boss) return false;
	return zone === undefined || ('zone' in source && source.zone === zone);
}

export type SimSlotName = SimOrderName;

function itemFitsSimSlot(itemId: number, slotName: SimSlotName): boolean {
	if (slotName !== 'mainhand' && slotName !== 'offhand') return true;
	const handType = getItem(itemId)?.handType;
	if (handType == null) return true;
	if (slotName === 'offhand') {
		return handType === HandType.HandTypeOneHand || handType === HandType.HandTypeOffHand;
	}
	return handType !== HandType.HandTypeOffHand;
}

export function simSlotsForPoolSlot(slot: ItemSlot, spec?: SpecId, itemId?: number): readonly SimSlotName[] {
	const simSlots: readonly SimSlotName[] = ((): readonly SimSlotName[] => {
		switch (slot) {
			case 'finger':
				return ['finger1', 'finger2'];
			case 'trinket':
				return ['trinket1', 'trinket2'];
			case 'weapon':
				if (itemId !== undefined && getItem(itemId)?.handType === HandType.HandTypeOffHand) {
					return ['offhand'];
				}
				return spec !== undefined && PlayerSpecs.fromProto(protoSpecFor(spec)).canDualWield ? ['mainhand', 'offhand'] : ['mainhand'];
			default:
				return [slot];
		}
	})();

	if (itemId === undefined) return simSlots;
	return simSlots.filter(slotName => itemFitsSimSlot(itemId, slotName));
}

export function mainHandLeavesOffHandFree(wornMainHandId: number | undefined): boolean {
	if (!wornMainHandId) return true;
	return getItem(wornMainHandId)?.handType !== HandType.HandTypeTwoHand;
}

export function offHandBlockedEntries(pool: readonly PoolEntry[], spec: SpecId | undefined, wornMainHandId: number | undefined): PoolEntry[] {
	if (mainHandLeavesOffHandFree(wornMainHandId)) return [];
	return pool.filter(e => {
		const simSlots = simSlotsForPoolSlot(e.slot, spec, e.itemId);
		return simSlots.length === 1 && simSlots[0] === 'offhand';
	});
}

export function oneHandBlockedEntries(pool: readonly PoolEntry[], spec: SpecId | undefined, wornMainHandId: number | undefined): PoolEntry[] {
	if (mainHandLeavesOffHandFree(wornMainHandId)) return [];
	return pool.filter(e => {
		if (e.slot !== 'weapon') return false;
		const handType = getItem(e.itemId)?.handType;
		if (handType == null || handType === HandType.HandTypeTwoHand) {
			return false;
		}
		const simSlots = simSlotsForPoolSlot(e.slot, spec, e.itemId);
		return !(simSlots.length === 1 && simSlots[0] === 'offhand');
	});
}
