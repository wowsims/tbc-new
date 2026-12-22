// What a player may equip: item and enchant eligibility, weapon-type rules and
// the gear identity keys the reforge cache is keyed on.
import {
	EnchantType,
	EquipmentSpec,
	HandType,
	ItemRandomSuffix,
	ItemSlot,
	ItemType,
	Profession,
	RangedWeaponType,
	Spec,
	Stat,
	WeaponType,
} from '@generated/proto/common';
import { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';

import { PlayerSpec } from '../player/player_spec';
import { PlayerSpecs } from '../player/specs';
import { intersection, swap } from '../utils/collections';
import type { Gear } from './gear';
import { Stats } from './stats';

export function isSharpWeaponType(weaponType: WeaponType): boolean {
	return [WeaponType.WeaponTypeAxe, WeaponType.WeaponTypeDagger, WeaponType.WeaponTypePolearm, WeaponType.WeaponTypeSword].includes(weaponType);
}

export function isBluntWeaponType(weaponType: WeaponType): boolean {
	return [WeaponType.WeaponTypeFist, WeaponType.WeaponTypeMace, WeaponType.WeaponTypeStaff].includes(weaponType);
}

// Custom functions for determining the EP value of meta gem effects.
// Default meta effect EP value is 0, so just handle the ones relevant to your spec.
const metaGemEffectEPs: Partial<Record<Spec, (gem: Gem, epWeights: Stats) => number>> = {
	[Spec.SpecDpsWarrior]: (gem: Gem, epWeights: Stats) => {
		// Relentless Earthstorm Diamond
		if (gem.id == 32409) {
			const relativeStrengthEP = 44.46 / epWeights.getStat(Stat.StatStrength);
			return relativeStrengthEP;
		}
		return 0;
	},
};

export function getMetaGemEffectEP<SpecType extends Spec>(playerSpec: PlayerSpec<SpecType>, gem: Gem, epWeights: Stats) {
	if (metaGemEffectEPs[playerSpec.specID]) {
		return metaGemEffectEPs[playerSpec.specID]!(gem, epWeights);
	} else {
		return 0;
	}
}

// Returns true if this item may be equipped in at least 1 slot for the given Spec.
export function canEquipItem<SpecType extends Spec>(item: Item, playerSpec: PlayerSpec<SpecType>, slot: ItemSlot | undefined): boolean {
	const playerClass = PlayerSpecs.getPlayerClass(playerSpec);
	if (item.classAllowlist.length > 0 && !item.classAllowlist.includes(playerClass.classID)) {
		return false;
	}

	if ([ItemType.ItemTypeFinger, ItemType.ItemTypeTrinket].includes(item.type)) {
		return true;
	}

	if (item.type == ItemType.ItemTypeWeapon) {
		const eligibleWeaponType = playerClass.weaponTypes.find(wt => wt.weaponType == item.weaponType);
		if (!eligibleWeaponType) {
			return false;
		}

		if (
			(item.handType == HandType.HandTypeOffHand || (item.handType == HandType.HandTypeOneHand && slot == ItemSlot.ItemSlotOffHand)) &&
			![WeaponType.WeaponTypeShield, WeaponType.WeaponTypeOffHand].includes(item.weaponType) &&
			!playerSpec.canDualWield
		) {
			return false;
		}

		if (item.handType == HandType.HandTypeTwoHand && !eligibleWeaponType.canUseTwoHand) {
			return false;
		}
		if (item.handType == HandType.HandTypeTwoHand && slot == ItemSlot.ItemSlotOffHand) {
			return false;
		}

		return true;
	}

	if (item.type == ItemType.ItemTypeRanged) {
		return playerClass.rangedWeaponTypes.includes(item.rangedWeaponType);
	}

	// At this point, we know the item is an armor piece (feet, chest, legs, etc).
	return playerClass.armorTypes[0] >= item.armorType;
}

const pvpSeasonFromName: Record<string, string> = {
	Wrathful: 'Season 8',
	Bloodthirsty: 'Season 8.5',
	Vicious: 'Season 9',
	Ruthless: 'Season 10',
	Cataclysmic: 'Season 11',
};

export const isPVPItem = (item: Item) => item?.name?.includes('Gladiator') || false;

export const getPVPSeasonFromItem = (item: Item) => {
	const seasonName = item.name.substring(0, item.name.indexOf(' '));
	return pvpSeasonFromName[seasonName] || undefined;
};

export const baseIlvl = (item: Item): number => item.scalingOptions?.[0]?.ilvl || item.ilvl;

// The stats an item adds by itself at its base item level (scaling option 0), against a mob type included, and those its
// effects grant, whatever triggers them.
export function itemGrantedStats(item: Item): Set<Stat> {
	const base = item.scalingOptions[0];
	const granted = [base?.stats ?? {}, ...(base?.mobTypeStats ?? []).map(entry => entry.stats)].flatMap(stats =>
		Object.entries(stats)
			.filter(([, value]) => value > 0)
			.map(([stat]) => Number(stat) as Stat),
	);
	return new Set([...granted, ...item.effectStats]);
}

// The stats a stat array holds above zero.
export const carriedStats = (values: ReadonlyArray<number>): Stat[] => values.flatMap((value, stat) => (value > 0 ? [stat as Stat] : []));

// Whether the item carries every one of the stats: by itself or its effects, or together with one of the random suffixes it can roll.
export function itemCarriesStats(item: Item, suffixes: ReadonlyArray<ItemRandomSuffix>, stats: ReadonlyArray<Stat>): boolean {
	const granted = itemGrantedStats(item);
	const covers = (suffixStats: ReadonlyArray<Stat>) => stats.every(stat => granted.has(stat) || suffixStats.includes(stat));
	return suffixes.length ? suffixes.some(suffix => covers(carriedStats(suffix.stats))) : covers([]);
}

const itemTypeToSlotsMap: Partial<Record<ItemType, Array<ItemSlot>>> = {
	[ItemType.ItemTypeUnknown]: [],
	[ItemType.ItemTypeHead]: [ItemSlot.ItemSlotHead],
	[ItemType.ItemTypeNeck]: [ItemSlot.ItemSlotNeck],
	[ItemType.ItemTypeShoulder]: [ItemSlot.ItemSlotShoulder],
	[ItemType.ItemTypeBack]: [ItemSlot.ItemSlotBack],
	[ItemType.ItemTypeChest]: [ItemSlot.ItemSlotChest],
	[ItemType.ItemTypeWrist]: [ItemSlot.ItemSlotWrist],
	[ItemType.ItemTypeHands]: [ItemSlot.ItemSlotHands],
	[ItemType.ItemTypeWaist]: [ItemSlot.ItemSlotWaist],
	[ItemType.ItemTypeLegs]: [ItemSlot.ItemSlotLegs],
	[ItemType.ItemTypeFeet]: [ItemSlot.ItemSlotFeet],
	[ItemType.ItemTypeFinger]: [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2],
	[ItemType.ItemTypeTrinket]: [ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2],
	[ItemType.ItemTypeRanged]: [ItemSlot.ItemSlotRanged],
};

export function getEligibleItemSlots(item: Item): Array<ItemSlot> {
	if (itemTypeToSlotsMap[item.type]) {
		return itemTypeToSlotsMap[item.type]!;
	}

	if (item.type == ItemType.ItemTypeWeapon) {
		if (item.handType == HandType.HandTypeMainHand) {
			return [ItemSlot.ItemSlotMainHand];
		} else if (item.handType == HandType.HandTypeOffHand) {
			return [ItemSlot.ItemSlotOffHand];
		} else {
			return [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand];
		}
	}

	// Should never reach here
	throw new Error('Could not find item slots for item: ' + Item.toJsonString(item));
}

export const isSecondaryItemSlot = (slot: ItemSlot) => slot === ItemSlot.ItemSlotFinger2 || slot === ItemSlot.ItemSlotTrinket2;

// Returns whether the given main-hand and off-hand items can be worn at the
// same time.
export function validWeaponCombo(mainHand: Item | null | undefined, offHand: Item | null | undefined): boolean {
	return mainHand?.handType != HandType.HandTypeTwoHand && offHand?.handType != HandType.HandTypeTwoHand;
}

export function getEligibleEnchantSlots(enchant: Enchant): Array<ItemSlot> {
	return [enchant.type]
		.concat(enchant.extraTypes || [])
		.map(type => {
			if (itemTypeToSlotsMap[type]) {
				return itemTypeToSlotsMap[type]!;
			}

			if (type == ItemType.ItemTypeWeapon) {
				return [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand];
			}

			// Should never reach here
			throw new Error('Could not find item slots for enchant: ' + Enchant.toJsonString(enchant));
		})
		.flat();
}

export function isOffHandOnlyEnchant(enchant: Enchant): boolean {
	return enchant.enchantType === EnchantType.EnchantTypeShield || enchant.enchantType === EnchantType.EnchantTypeOffHand;
}

export function enchantAppliesToItem(enchant: Enchant, item: Item): boolean {
	const sharedSlots = intersection(getEligibleEnchantSlots(enchant), getEligibleItemSlots(item));
	if (!sharedSlots.length) return false;

	if (enchant.enchantType === EnchantType.EnchantTypeTwoHand && item.handType !== HandType.HandTypeTwoHand) return false;

	if (enchant.enchantType === EnchantType.EnchantTypeStaff && item.weaponType !== WeaponType.WeaponTypeStaff) return false;

	if (enchant.enchantType === EnchantType.EnchantTypeShield && item.weaponType !== WeaponType.WeaponTypeShield) return false;

	if (
		(enchant.enchantType === EnchantType.EnchantTypeOffHand) !==
		(item.weaponType === WeaponType.WeaponTypeOffHand ||
			// All off-hand enchants can be applied to shields as well
			(item.weaponType === WeaponType.WeaponTypeShield && enchant.enchantType !== EnchantType.EnchantTypeShield))
	)
		return false;

	if (enchant.type == ItemType.ItemTypeRanged) {
		if (
			![RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeCrossbow, RangedWeaponType.RangedWeaponTypeGun].includes(
				item.rangedWeaponType,
			)
		)
			return false;
	}

	if (item.rangedWeaponType != RangedWeaponType.RangedWeaponTypeWand && item.rangedWeaponType > 0 && enchant.type != ItemType.ItemTypeRanged) {
		return false;
	}

	return true;
}

export function canEquipEnchant<SpecType extends Spec>(enchant: Enchant, playerSpec: PlayerSpec<SpecType>, hasEnchanting: boolean): boolean {
	if (enchant.classAllowlist.length > 0 && !enchant.classAllowlist.includes(playerSpec.classID)) {
		return false;
	}

	// This enchant requires the Enchanting profession.
	if (enchant.requiredProfession == Profession.Enchanting && !hasEnchanting) {
		return false;
	}

	return true;
}

/**
 * Fingerprint for comparing or deduplicating gear sets: item, random suffix, enchant, plus
 * the head meta gem. Other gems are deliberately excluded — two sets differing only there
 * are the same bulk-sim input.
 *
 * NOT a cache key. Use getReforgeCacheGearKey or getSuggestGemsCacheGearKey for anything that
 * keys an optimizer result.
 */
export function getGearIdentityKey(spec: EquipmentSpec): string {
	return buildGearKey(spec);
}

/**
 * getGearIdentityKey with every gem in: the fingerprint the gem optimizer's gear sets differ by, which can be the
 * equipped items with other gems. Every slot is keyed as frozen, which keys its full set of gems.
 */
export function getGearKeyWithGems(spec: EquipmentSpec): string {
	return buildGearKey(
		spec,
		spec.items.map((_, slot) => slot),
	);
}

/** What tells two sets of gear apart in Upgrades: every gem counts, see getGearKeyWithGems. */
export const gearIdentityKey = (gear: Gear): string => getGearKeyWithGems(gear.asSpec());

/**
 * Cache key for a gem-optimizer result: everything the result's stats depend on. Which socket
 * each gem ends up in also depends on the gems equipped, see getSuggestGemsCacheGearKey. It
 * clears every non-meta gem in a non-frozen slot before solving (see clearGems), so the
 * equipped gems that survive — a frozen slot's full set, and the head meta — are exactly
 * what the identity fingerprint already encodes, plus each frozen slot's frozen marker.
 */
export function getReforgeCacheGearKey(spec: EquipmentSpec, frozenItemSlots?: readonly ItemSlot[]): string {
	return buildGearKey(spec, frozenItemSlots);
}

/**
 * Cache key for Suggest Gems. The gems' stats do not depend on what is socketed, but which socket
 * each one goes to does: the optimizer leaves a gem where it already is when it can. The item ids
 * go in again because the shared key ignores which ring or trinket is in which slot.
 */
export function getSuggestGemsCacheGearKey(spec: EquipmentSpec, frozenItemSlots?: readonly ItemSlot[]): string {
	const socketed = spec.items.map(item => [item.id, ...(item.gems ?? [])].join(','));
	return [getReforgeCacheGearKey(spec, frozenItemSlots), ...socketed].join('|');
}

function buildGearKey(spec: EquipmentSpec, frozenItemSlots?: readonly ItemSlot[]): string {
	const items = spec.items;
	const frozenSlots = frozenItemSlots ?? [];
	const frozenSlotMask = frozenSlots.length ? new Uint8Array(items.length) : undefined;
	if (frozenSlotMask) {
		for (let i = 0; i < frozenSlots.length; i++) {
			const slot = frozenSlots[i];
			if (slot >= 0 && slot < items.length) {
				frozenSlotMask[slot] = 1;
			}
		}
	}
	const itemKeys = new Array<string>(items.length);
	for (let slotIdx = 0; slotIdx < items.length; slotIdx++) {
		const item = items[slotIdx];
		if (!item?.id) {
			itemKeys[slotIdx] = '';
			continue;
		}

		const itemSlot = slotIdx as ItemSlot;
		const isFrozen = !!frozenSlotMask?.[itemSlot];
		const gemFingerprint = isFrozen
			? (item.gems ?? []).map(gemId => gemId ?? 0).join(',')
			: String(itemSlot === ItemSlot.ItemSlotHead ? (item.gems?.[0] ?? 0) : 0);
		const reforgeFingerprint = 0;
		itemKeys[slotIdx] = [item.id, item.randomSuffix ?? 0, item.enchant ?? 0, reforgeFingerprint, gemFingerprint].join(':');
		// Frozen-ness has to travel with the item through the paired-slot normalization
		// below, or swapping two rings with one of them frozen collapses to a single key
		// while the optimizer (which freezes by slot index) must leave a different ring
		// alone in each case. Appended rather than joined in so unfrozen keys - the ones
		// already in users' caches - stay byte-identical.
		if (isFrozen) {
			itemKeys[slotIdx] += ':frozen';
		}
	}

	const reorderPairedSlots = (firstSlot: ItemSlot, secondSlot: ItemSlot): void => {
		if (itemKeys[firstSlot] > itemKeys[secondSlot]) {
			swap(itemKeys, firstSlot, secondSlot);
		}
	};

	// Normalize interchangeable slots so equivalent gear layouts share a cache key.
	reorderPairedSlots(ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2);
	reorderPairedSlots(ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2);

	return itemKeys.join('|');
}
