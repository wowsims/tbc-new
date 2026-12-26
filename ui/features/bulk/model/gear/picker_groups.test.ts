import { HandType, ItemSlot } from '@generated/proto/common';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import type { BulkPickerEntry } from '@sim/bulk/types';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { describe, expect, it } from 'vitest';

import { addPickerEntry, frozenItemSlot, isBatchCopyOfWorn, pickerEntryAt, removePickerEntry, updatePickerEntry } from './picker_groups';

type ItemOverrides = { unique?: boolean; limitCategory?: number; handType?: HandType; suffixId?: number };
const item = (id: number, { suffixId = 0, ...overrides }: ItemOverrides = {}) =>
	({
		id,
		_randomSuffix: suffixId ? { id: suffixId } : null,
		_item: { id, unique: false, limitCategory: 0, handType: HandType.HandTypeOneHand, ...overrides },
	}) as unknown as EquippedItem;
const order = (entries: readonly BulkPickerEntry[]) => entries.map(entry => entry.index);
const addAll = (bulkSlot: BulkSimItemSlot, adds: Array<[number, EquippedItem]>): readonly BulkPickerEntry[] =>
	adds.reduce<readonly BulkPickerEntry[]>((entries, [index, added]) => {
		const next = addPickerEntry(bulkSlot, entries, index, added);
		if (next === 'duplicate') throw new Error(`rejected index ${index}`);
		return next;
	}, []);

describe('addPickerEntry', () => {
	it('puts equipped entries in front of the batch and keeps the batch in index order', () => {
		const entries = addAll(BulkSimItemSlot.ItemSlotHead, [
			[0, item(1)],
			[1, item(2)],
			[-1, item(3)],
			[-2, item(4)],
		]);

		expect(order(entries)).toEqual([-2, -1, 0, 1]);
	});

	it('rejects a second copy in a single-slot group and allows two in a paired one', () => {
		const head = addAll(BulkSimItemSlot.ItemSlotHead, [[0, item(7)]]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotHead, head, 1, item(7))).toBe('duplicate');

		const finger = addAll(BulkSimItemSlot.ItemSlotFinger, [
			[0, item(7)],
			[1, item(7)],
		]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotFinger, finger, 2, item(7))).toBe('duplicate');
	});

	it('allows only one copy of a unique item even in a paired slot', () => {
		const trinket = addAll(BulkSimItemSlot.ItemSlotTrinket, [[0, item(9, { unique: true })]]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotTrinket, trinket, 1, item(9, { unique: true }))).toBe('duplicate');
	});

	it('allows only one copy of a limit-category item even in a paired slot', () => {
		const trinket = addAll(BulkSimItemSlot.ItemSlotTrinket, [[0, item(9, { limitCategory: 326 })]]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotTrinket, trinket, 1, item(9, { limitCategory: 326 }))).toBe('duplicate');
	});

	it('allows two copies of a one-handed weapon', () => {
		const weapons = addAll(BulkSimItemSlot.ItemSlotHandWeapon, [
			[0, item(7, { handType: HandType.HandTypeOneHand })],
			[1, item(7, { handType: HandType.HandTypeOneHand })],
		]);
		expect(order(weapons)).toEqual([0, 1]);
	});

	it.each([
		['two-handed', HandType.HandTypeTwoHand],
		['main-hand-only', HandType.HandTypeMainHand],
		['off-hand-only', HandType.HandTypeOffHand],
	])('rejects a second copy of a %s weapon, which no player can wield twice', (_name, handType) => {
		const weapons = addAll(BulkSimItemSlot.ItemSlotHandWeapon, [[0, item(7, { handType })]]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotHandWeapon, weapons, 1, item(7, { handType }))).toBe('duplicate');
	});

	// A batch copy of a worn unique ring or trinket rendered as one more locked "equipped" entry with no remove button.
	it.each([
		['a head piece', BulkSimItemSlot.ItemSlotHead, false],
		['a unique ring', BulkSimItemSlot.ItemSlotFinger, true],
		['a unique trinket', BulkSimItemSlot.ItemSlotTrinket, true],
	])('evicts a batch copy of newly equipped %s', (_name, bulkSlot, unique) => {
		const entries = addAll(bulkSlot, [
			[0, item(7, { unique })],
			[1, item(8, { unique })],
			[-1, item(7, { unique })],
			[-2, item(8, { unique })],
		]);
		expect(order(entries)).toEqual([-2, -1]);
	});

	// The engine keeps a batch copy of a worn item it can stack, so a non-unique ring or trinket goes in both slots.
	it.each([BulkSimItemSlot.ItemSlotFinger, BulkSimItemSlot.ItemSlotTrinket])(
		'keeps a batch copy of a newly equipped non-unique item in group %s, and renders it removable',
		bulkSlot => {
			const entries = addAll(bulkSlot, [
				[0, item(7)],
				[-1, item(7)],
			]);
			expect(order(entries)).toEqual([-1, 0]);
			expect(isBatchCopyOfWorn(bulkSlot, entries, item(7))).toBe(false);
		},
	);

	it('keeps a batch copy of an equipped one-handed weapon, which puts it in both hands', () => {
		const weapons = addAll(BulkSimItemSlot.ItemSlotHandWeapon, [
			[0, item(7)],
			[-1, item(7)],
		]);
		expect(order(weapons)).toEqual([-1, 0]);
	});

	it('rejects a batch copy of an equipped unique ring, even when the ring is worn in one slot only', () => {
		const finger = addAll(BulkSimItemSlot.ItemSlotFinger, [
			[-1, item(7, { unique: true })],
			[-2, item(8)],
		]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotFinger, finger, 0, item(7, { unique: true }))).toBe('duplicate');
	});

	it('accepts a batch copy of an equipped non-unique ring worn in one slot, and refuses one worn in both', () => {
		const oneSlot = addAll(BulkSimItemSlot.ItemSlotFinger, [
			[-1, item(7)],
			[-2, item(8)],
		]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotFinger, oneSlot, 0, item(7))).not.toBe('duplicate');

		const bothSlots = addAll(BulkSimItemSlot.ItemSlotFinger, [
			[-1, item(7)],
			[-2, item(7)],
		]);
		expect(addPickerEntry(BulkSimItemSlot.ItemSlotFinger, bothSlots, 0, item(7))).toBe('duplicate');
	});

	it('keeps a batch ring with another random suffix than the worn copy', () => {
		const finger = addAll(BulkSimItemSlot.ItemSlotFinger, [
			[0, item(7, { suffixId: 2 })],
			[-1, item(7, { suffixId: 1 })],
		]);
		expect(order(finger)).toEqual([-1, 0]);
	});

	it('re-adding an index moves it rather than duplicating it', () => {
		const entries = addAll(BulkSimItemSlot.ItemSlotHead, [
			[0, item(1)],
			[1, item(2)],
			[0, item(3)],
		]);

		expect(order(entries)).toEqual([1, 0]);
		expect(entries.map(entry => entry.item.id)).toEqual([2, 3]);
	});

	it('leaves the entries it was given untouched', () => {
		const before = addAll(BulkSimItemSlot.ItemSlotHead, [[0, item(1)]]);
		addPickerEntry(BulkSimItemSlot.ItemSlotHead, before, 1, item(2));

		expect(order(before)).toEqual([0]);
	});
});

describe('updatePickerEntry', () => {
	it('replaces the entry, and reports a miss so the caller can raise its own notice', () => {
		const entries = addAll(BulkSimItemSlot.ItemSlotHead, [[0, item(1)]]);

		expect(updatePickerEntry(entries, 0, item(5))?.map(entry => entry.item.id)).toEqual([5]);
		expect(updatePickerEntry(entries, 3, item(6))).toBeNull();
	});
});

describe('removePickerEntry', () => {
	it('drops the entry at that index, and is a no-op when there is nothing there', () => {
		const entries = addAll(BulkSimItemSlot.ItemSlotHead, [[0, item(1)]]);
		expect(pickerEntryAt(entries, 0)?.item.id).toBe(1);

		const removed = removePickerEntry(entries, 0);
		expect(pickerEntryAt(removed, 0)).toBeNull();
		expect(removePickerEntry(removed, 0)).toEqual([]);
	});
});

describe('frozenItemSlot', () => {
	const gearOf = (entries: Array<[ItemSlot, EquippedItem | null]>) => {
		const map = new Map(entries);
		return { getEquippedItem: (slot: ItemSlot) => map.get(slot) ?? null };
	};
	const SLOTS: ItemSlot[] = [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2];
	const equatable = (id: number) => ({ id, equals: (other: { id: number }) => other?.id === id }) as unknown as EquippedItem;

	it('is null when nothing is frozen, and when the group has no slot pair', () => {
		expect(frozenItemSlot(gearOf([]), SLOTS, null)).toBeNull();
		expect(frozenItemSlot(gearOf([]), undefined, equatable(1))).toBeNull();
	});

	it('prefers the slot holding the very object that was frozen', () => {
		const first = equatable(1);
		const second = equatable(1);
		const gear = gearOf([
			[ItemSlot.ItemSlotFinger1, first],
			[ItemSlot.ItemSlotFinger2, second],
		]);

		expect(frozenItemSlot(gear, SLOTS, second)).toBe(ItemSlot.ItemSlotFinger2);
	});

	it('falls back to an equal item, so a piece moved between the pair stays frozen', () => {
		const gear = gearOf([[ItemSlot.ItemSlotFinger2, equatable(7)]]);

		expect(frozenItemSlot(gear, SLOTS, equatable(7))).toBe(ItemSlot.ItemSlotFinger2);
		expect(frozenItemSlot(gear, SLOTS, equatable(8))).toBeNull();
	});
});
