import { ArmorType, Class, HandType, ItemSlot, ItemSpec, ItemType, Spec, WeaponType } from '@generated/proto/common';
import i18n from '@i18n/config';
import { BulkSimItemSlot } from '@sim/bulk/constants_auto_gen';
import type { BulkPickerEntry } from '@sim/bulk/types';
import { getBulkPlayerHands } from '@sim/bulk/utils';
import type { Player } from '@sim/player/player';
import type { PlayerSpec } from '@sim/player/player_spec';
import { PlayerSpecs } from '@sim/player/specs';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { bulkState, patchBulkState } from '@sim/settings/bulk_settings';
import { createSimStore, seedKeyed } from '@sim/state/sim_store';
import { toastManager } from '@ui-kit/Toast';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { bulkGroupListsItem, createBulkAddGearData, createBulkGearData } from './gear_data';
import { addBulkItems, loadEquippedBulkItems, removeBulkItemByIndex, seedBulkPickerGroups, updateBulkItem } from './items';

vi.mock('@ui-kit/Toast', () => ({ toastManager: { add: vi.fn() } }));

// These run the real slot-eligibility helpers, so the fake item has to be a real enough `Item`:
// they read only `type`, `id`, `classAllowlist` and `armorType`, and for a weapon `weaponType` and `handType`.
const STORE_KEY = 0;
const HELM_ID = 1000;
const helmSpec = ItemSpec.create({ id: HELM_ID });
const helm = {
	id: HELM_ID,
	item: { id: HELM_ID, type: ItemType.ItemTypeHead, classAllowlist: [], armorType: ArmorType.ArmorTypeCloth },
	_item: { id: HELM_ID, name: 'Helm' },
	withDynamicStats: () => helm,
} as unknown as EquippedItem;
const RING_ID = 2000;
const OTHER_RING_ID = 2001;
// Band of Devastation: a ring with no unique flag, so both finger slots can wear it.
const NON_UNIQUE_RING_ID = 32526;
const ringSpec = ItemSpec.create({ id: RING_ID });
const otherRingSpec = ItemSpec.create({ id: OTHER_RING_ID });
const nonUniqueRingSpec = ItemSpec.create({ id: NON_UNIQUE_RING_ID });
const fakeRing = (id: number, unique: boolean): EquippedItem => {
	const ring = {
		id,
		item: { id, type: ItemType.ItemTypeFinger, classAllowlist: [] },
		_item: { id, name: `Ring ${id}`, unique, limitCategory: 0 },
		withDynamicStats: () => ring,
	};
	return ring as unknown as EquippedItem;
};
const ring = fakeRing(RING_ID, true);
const otherRing = fakeRing(OTHER_RING_ID, true);
const nonUniqueRing = fakeRing(NON_UNIQUE_RING_ID, false);

const capSpec = ItemSpec.create({ id: 1001 });
const cap = { id: 1001 } as unknown as EquippedItem;

const AXE_ID = 1002;
const axeSpec = ItemSpec.create({ id: AXE_ID });
const axeItem = {
	id: AXE_ID,
	name: 'Axe',
	type: ItemType.ItemTypeWeapon,
	classAllowlist: [],
	weaponType: WeaponType.WeaponTypeAxe,
	handType: HandType.HandTypeTwoHand,
};
const axe = { id: AXE_ID, item: axeItem, _item: { ...axeItem, unique: false, limitCategory: 0 }, withDynamicStats: () => axe } as unknown as EquippedItem;

let store: ReturnType<typeof createSimStore>;
let equipped: Array<EquippedItem | null>;
let player: Player<any>;

beforeEach(() => {
	vi.mocked(toastManager.add).mockClear();
	store = createSimStore();
	seedKeyed(store, 'bulk', STORE_KEY, {
		items: [],
		pickerGroups: new Map<BulkSimItemSlot, readonly BulkPickerEntry[]>([
			[BulkSimItemSlot.ItemSlotHead, []],
			[BulkSimItemSlot.ItemSlotFinger, []],
		]),
		isRunning: false,
		v: { settings: 0, items: 0 },
	} as never);
	equipped = [];
	player = {
		storeKey: STORE_KEY,
		sim: { store, db: { lookupItemSpec: (spec: ItemSpec) => [helm, axe, ring, otherRing, nonUniqueRing].find(item => item.id === spec.id) ?? null } },
		getSpec: () => Spec.SpecDpsWarrior,
		getClass: () => Class.ClassWarrior,
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		getEquippedItems: () => equipped,
	} as unknown as Player<any>;
});

const toasts = () => vi.mocked(toastManager.add).mock.calls.map(([toast]) => toast.body);

describe('addBulkItems', () => {
	it('says a picked item is equipped when it is the worn one, and adds nothing', () => {
		patchBulkState(player, { pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: -1, item: helm }]]]) });

		addBulkItems(player, [helmSpec]);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_equipped', { itemName: 'Helm' })]);
		expect(bulkState(player).items).toEqual([]);
	});

	it('says a picked item is already added when it is in the batch', () => {
		addBulkItems(player, [helmSpec], true);

		addBulkItems(player, [helmSpec]);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_unique', { itemName: 'Helm' })]);
		expect(bulkState(player).items).toEqual([helmSpec]);
	});

	it('adds a second copy of a worn non-unique ring, and refuses one of a worn unique ring', () => {
		equipped[ItemSlot.ItemSlotFinger1] = nonUniqueRing;
		equipped[ItemSlot.ItemSlotFinger2] = ring;
		loadEquippedBulkItems(player);

		addBulkItems(player, [nonUniqueRingSpec, ringSpec]);

		expect(vi.mocked(toastManager.add).mock.calls.map(([toast]) => toast.variant)).toEqual(['success', 'error']);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -2, item: ring },
			{ index: -1, item: nonUniqueRing },
			{ index: 0, item: nonUniqueRing },
		]);
	});

	it('counts the items the player cannot wear or the database does not hold', () => {
		expect(addBulkItems(player, [helmSpec, ItemSpec.create({ id: 99999 })], true)).toBe(1);
		expect(bulkState(player).items).toEqual([helmSpec]);
	});
});

describe('updateBulkItem', () => {
	it('swaps a pick to a worn non-unique ring', () => {
		patchBulkState(player, {
			items: [otherRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: otherRing }]]]),
		});
		equipped[ItemSlot.ItemSlotFinger1] = nonUniqueRing;
		loadEquippedBulkItems(player);

		updateBulkItem(player, 0, nonUniqueRingSpec);

		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -1, item: nonUniqueRing },
			{ index: 0, item: nonUniqueRing },
		]);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
	});

	it('says the item is equipped when a pick is swapped to the worn one, and keeps the pick', () => {
		const groups = new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: 0, item: cap }]]]);
		patchBulkState(player, { items: [capSpec], pickerGroups: groups });
		equipped[ItemSlot.ItemSlotHead] = helm;
		loadEquippedBulkItems(player);

		updateBulkItem(player, 0, helmSpec);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_equipped', { itemName: 'Helm' })]);
		expect(bulkState(player).items).toEqual([capSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotHead)).toEqual([
			{ index: -1, item: helm },
			{ index: 0, item: cap },
		]);
	});

	it('says the item is equipped when a pick is swapped to a worn unique ring, and keeps the pick', () => {
		patchBulkState(player, {
			items: [otherRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: otherRing }]]]),
		});
		equipped[ItemSlot.ItemSlotFinger1] = ring;
		loadEquippedBulkItems(player);

		updateBulkItem(player, 0, ringSpec);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_equipped', { itemName: `Ring ${RING_ID}` })]);
		expect(bulkState(player).items).toEqual([otherRingSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)).toEqual([
			{ index: -1, item: ring },
			{ index: 0, item: otherRing },
		]);
	});

	it('says the item is already added when a pick is swapped to the item of another pick, and keeps both picks', () => {
		const picks = [
			{ index: 0, item: helm },
			{ index: 1, item: cap },
		];
		patchBulkState(player, { items: [helmSpec, capSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, picks]]) });

		updateBulkItem(player, 1, helmSpec);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_unique', { itemName: 'Helm' })]);
		expect(bulkState(player).items).toEqual([helmSpec, capSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotHead)).toEqual(picks);
	});

	it("says the item is equipped when a dual-wielder's weapon pick is swapped to the worn two-hander, and keeps the pick", () => {
		const weapons = [
			{ index: -1, item: axe },
			{ index: 0, item: cap },
		];
		patchBulkState(player, { items: [capSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHandWeapon, weapons]]) });
		equipped[ItemSlot.ItemSlotMainHand] = axe;

		updateBulkItem(player, 0, axeSpec);

		expect(toasts()).toEqual([i18n.t('bulk_tab.search.item_equipped', { itemName: 'Axe' })]);
		expect(bulkState(player).items).toEqual([capSpec]);
		expect(bulkState(player).pickerGroups.get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual(weapons);
	});
});

describe('loadEquippedBulkItems', () => {
	it('drops the batch spec of an item that has since been equipped, not just its picker entry', () => {
		patchBulkState(player, { items: [helmSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: 0, item: helm }]]]) });
		equipped[ItemSlot.ItemSlotHead] = helm;

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotHead)
				?.map(entry => entry.index),
		).toEqual([-1]);
		// Left in the batch it would sim, count toward the combinations readout, and be re-persisted.
		expect(bulkState(player).items).toEqual([null]);
	});

	it('keeps a batch spec the equipped gear does not cover', () => {
		patchBulkState(player, { items: [helmSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotHead, [{ index: 0, item: helm }]]]) });

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotHead)
				?.map(entry => entry.index),
		).toEqual([0]);
		expect(bulkState(player).items).toEqual([helmSpec]);
	});

	it('drops the batch spec of a unique ring worn in one finger slot, so the group holds the two worn rings only', () => {
		patchBulkState(player, { items: [ringSpec], pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: ring }]]]) });
		equipped[ItemSlot.ItemSlotFinger1] = ring;
		equipped[ItemSlot.ItemSlotFinger2] = otherRing;

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)
				?.map(entry => entry.index),
		).toEqual([-2, -1]);
		expect(bulkState(player).items).toEqual([null]);
	});

	// The engine keeps a batch copy of a worn ring both finger slots can hold, which is how it tries the ring in both.
	it('keeps the batch spec of a non-unique ring worn in one finger slot', () => {
		patchBulkState(player, {
			items: [nonUniqueRingSpec],
			pickerGroups: new Map([[BulkSimItemSlot.ItemSlotFinger, [{ index: 0, item: nonUniqueRing }]]]),
		});
		equipped[ItemSlot.ItemSlotFinger1] = nonUniqueRing;
		equipped[ItemSlot.ItemSlotFinger2] = otherRing;

		loadEquippedBulkItems(player);

		expect(
			bulkState(player)
				.pickerGroups.get(BulkSimItemSlot.ItemSlotFinger)
				?.map(entry => entry.index),
		).toEqual([-2, -1, 0]);
		expect(bulkState(player).items).toEqual([nonUniqueRingSpec]);
	});
});

describe('hand groups', () => {
	const fakeWeapon = (id: number, handType: HandType, weaponType: WeaponType): EquippedItem => {
		const fields = { id, name: `Weapon ${id}`, type: ItemType.ItemTypeWeapon, classAllowlist: [], weaponType, handType };
		const weapon = { id, item: fields, _item: { ...fields, unique: false, limitCategory: 0 }, withDynamicStats: () => weapon };
		return weapon as unknown as EquippedItem;
	};
	const shield = fakeWeapon(3000, HandType.HandTypeOffHand, WeaponType.WeaponTypeShield);
	const sword = fakeWeapon(3001, HandType.HandTypeOneHand, WeaponType.WeaponTypeSword);
	const dagger = fakeWeapon(3002, HandType.HandTypeOneHand, WeaponType.WeaponTypeDagger);
	const shieldSpec = ItemSpec.create({ id: shield.id });
	const swordSpec = ItemSpec.create({ id: sword.id });

	const playerOf = (spec: Spec, playerClass: Class, playerSpec: PlayerSpec<any>) => {
		const of = {
			storeKey: STORE_KEY,
			sim: { store, db: { lookupItemSpec: (item: ItemSpec) => [shield, sword, dagger].find(known => known.id === item.id) ?? null } },
			getSpec: () => spec,
			getClass: () => playerClass,
			getPlayerSpec: () => playerSpec,
			getEquippedItems: () => equipped,
		} as unknown as Player<any>;
		seedBulkPickerGroups(of);
		return of;
	};
	const tank = () => playerOf(Spec.SpecProtectionWarrior, Class.ClassWarrior, PlayerSpecs.ProtectionWarrior);
	const groupsOf = (of: Player<any>) => bulkState(of).pickerGroups;

	describe('for Protection Warrior', () => {
		it('offers Weapons, then Off Hand, then Ranged, and no Main Hand group', () => {
			const slots = [...groupsOf(tank()).keys()];

			expect(slots.slice(-3)).toEqual([BulkSimItemSlot.ItemSlotHandWeapon, BulkSimItemSlot.ItemSlotOffHand, BulkSimItemSlot.ItemSlotRanged]);
			expect(slots).not.toContain(BulkSimItemSlot.ItemSlotMainHand);
		});

		it('adds a shield to Off Hand and a one-hander to Weapons, each once in the batch', () => {
			const of = tank();

			addBulkItems(of, [shieldSpec, swordSpec], true);

			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotOffHand)).toEqual([{ index: 0, item: shield }]);
			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual([{ index: 1, item: sword }]);
			expect(bulkState(of).items).toEqual([shieldSpec, swordSpec]);
		});

		it('loads a worn shield into Off Hand', () => {
			const of = tank();
			equipped[ItemSlot.ItemSlotMainHand] = sword;
			equipped[ItemSlot.ItemSlotOffHand] = shield;

			loadEquippedBulkItems(of);

			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotOffHand)).toEqual([{ index: -1, item: shield }]);
			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual([{ index: -1, item: sword }]);
		});

		it('loads a one-hander worn in the off hand into Weapons beside the main hand', () => {
			const of = tank();
			equipped[ItemSlot.ItemSlotMainHand] = sword;
			equipped[ItemSlot.ItemSlotOffHand] = dagger;

			loadEquippedBulkItems(of);

			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual([
				{ index: -2, item: dagger },
				{ index: -1, item: sword },
			]);
			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotOffHand)).toEqual([]);
		});

		it('clears a removed shield from Off Hand', () => {
			const of = tank();
			addBulkItems(of, [shieldSpec], true);

			removeBulkItemByIndex(of, 0, true);

			expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotOffHand)).toEqual([]);
			expect(bulkState(of).items).toEqual([null]);
		});

		it('lists for Off Hand, on its add list and on a row, only what the main hand cannot hold', () => {
			const of = tank();
			addBulkItems(of, [shieldSpec], true);
			const hands = getBulkPlayerHands(of);
			const add = createBulkAddGearData(of, [ItemSlot.ItemSlotOffHand], bulkGroupListsItem(BulkSimItemSlot.ItemSlotOffHand, hands));
			const row = createBulkGearData(of, BulkSimItemSlot.ItemSlotOffHand, 0);

			for (const gearData of [add, row]) {
				expect(gearData.listsItem!(shield.item)).toBe(true);
				expect(gearData.listsItem!(sword.item)).toBe(false);
			}
			expect(createBulkGearData(of, BulkSimItemSlot.ItemSlotHandWeapon, 0).listsItem).toBeUndefined();
		});
	});

	it('keeps a shield in Weapons and offers no Off Hand group for any other dual wielder', () => {
		const of = playerOf(Spec.SpecDpsWarrior, Class.ClassWarrior, PlayerSpecs.DpsWarrior);

		addBulkItems(of, [shieldSpec], true);

		expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotHandWeapon)).toEqual([{ index: 0, item: shield }]);
		expect(groupsOf(of).has(BulkSimItemSlot.ItemSlotOffHand)).toBe(false);
		expect([...groupsOf(of).keys()].slice(-2)).toEqual([BulkSimItemSlot.ItemSlotRanged, BulkSimItemSlot.ItemSlotHandWeapon]);
	});

	it('keeps main hand and off hand apart, with no Weapons group, for a spec that cannot dual wield', () => {
		const of = playerOf(Spec.SpecRetributionPaladin, Class.ClassPaladin, PlayerSpecs.RetributionPaladin);

		addBulkItems(of, [shieldSpec, swordSpec], true);

		expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotOffHand)).toEqual([{ index: 0, item: shield }]);
		expect(groupsOf(of).get(BulkSimItemSlot.ItemSlotMainHand)).toEqual([{ index: 1, item: sword }]);
		expect(groupsOf(of).has(BulkSimItemSlot.ItemSlotHandWeapon)).toBe(false);
		expect([...groupsOf(of).keys()].slice(-3)).toEqual([BulkSimItemSlot.ItemSlotMainHand, BulkSimItemSlot.ItemSlotOffHand, BulkSimItemSlot.ItemSlotRanged]);
	});
});
