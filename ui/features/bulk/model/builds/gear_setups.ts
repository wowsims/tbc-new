import { presetSlotEffectIds } from '@features/enchant-presets/model/enchant_presets';
import { ItemSlot, UnitStats } from '@generated/proto/common';
import type { BulkEnchantPreset, UIEnchant } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { BulkGearSetup, BulkRankedResult } from '@sim/bulk/types';
import type { Player } from '@sim/player/player';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { Gear } from '@sim/proto/gear';
import { canEquipEnchant, enchantAppliesToItem, gearIdentityKey } from '@sim/proto/items';
import type { Stats } from '@sim/proto/stats';

import type { BulkEnchantPick } from './enchant_picks';
import type { BulkGearSetPick } from './gear_sets';

export const bonusStatsKey = (bonusStats: Stats): string => UnitStats.toJsonString(bonusStats.toProto());

// Every gem in: two saved sets that differ only in their gems are two setups.
export const builtGearKey = gearIdentityKey;

const gearSetupKey = (setup: Pick<BulkGearSetup, 'gear' | 'bonusStats'>): string => `${builtGearKey(setup.gear)}|${bonusStatsKey(setup.bonusStats)}`;

// The slot's enchant list as Gear mode reads it, with Enchanting taken as known: each request drops the ring enchants
// by its own professions.
const slotEnchants = (player: Player<any>, slot: ItemSlot): UIEnchant[] =>
	player.sim.db.getEnchants(slot).filter(enchant => canEquipEnchant(enchant, player.getPlayerSpec(), true));

interface SlotChoices {
	slot: ItemSlot;
	/** The item as the set wears it, then with each enchant it may take. */
	items: EquippedItem[];
}

// Each slot keeps the set's own enchant, or none, or takes a fitting enchant any of the presets holds for it. A slot with
// nothing to take is left out.
const enchantChoices = (player: Player<any>, gear: Gear, presets: readonly BulkEnchantPreset[]): SlotChoices[] =>
	gear.getItemSlots().flatMap(slot => {
		const equipped = gear.getEquippedItem(slot);
		if (!equipped) return [];
		const rows = slotEnchants(player, slot);
		const items = presetSlotEffectIds(presets, slot).flatMap((effectId): EquippedItem[] => {
			if (effectId === equipped.enchant?.effectId) return [];
			const enchant = rows.find(row => row.effectId === effectId && enchantAppliesToItem(row, equipped.item));
			return enchant ? [equipped.withEnchant(enchant)] : [];
		});
		return items.length ? [{ slot, items: [equipped, ...items] }] : [];
	});

// Every combination of the choices, the set with its own enchants first.
const enchantVariants = (gear: Gear, choices: readonly SlotChoices[]): Gear[] => {
	let variants = [gear];
	for (const { slot, items } of choices) {
		// Set in place: `withEquippedItem` would unequip the other ring of a shared limit category.
		variants = variants.flatMap(variant =>
			items.map(item => {
				const slots = variant.asMap();
				slots[slot] = item;
				return new Gear(slots);
			}),
		);
	}
	return variants;
};

const firstOfEachKey = (setups: readonly BulkGearSetup[]): BulkGearSetup[] => {
	const seen = new Set<string>();
	return setups.filter(setup => {
		const key = gearSetupKey(setup);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

const isRing = ({ slot }: SlotChoices): boolean => slot === ItemSlot.ItemSlotFinger1 || slot === ItemSlot.ItemSlotFinger2;

const setupOf = ({ name, gear: gearSetGear, bonusStats }: BulkGearSetPick, gear: Gear): BulkGearSetup => ({ gearSet: name, gear, gearSetGear, bonusStats });

// Gear set major, the enchant presets pooled per slot. A setup equal to an earlier one, such as a set that already wears
// a preset's enchant, is dropped. With `ringEnchants` false the rings keep the set's own.
export const bulkGearSetups = (
	player: Player<any>,
	gearSets: readonly BulkGearSetPick[],
	enchantPicks: readonly BulkEnchantPick[],
	ringEnchants = true,
): BulkGearSetup[] => {
	const presets = enchantPicks.map(pick => pick.preset);
	return firstOfEachKey(
		gearSets.flatMap(gearSet => {
			const choices = enchantChoices(player, gearSet.gear, presets).filter(choice => ringEnchants || !isRing(choice));
			return enchantVariants(gearSet.gear, choices).map(gear => setupOf(gearSet, gear));
		}),
	);
};

/** Whether a request with this many candidates is over a limit of the batch, whatever its Top results. */
export type TooManyCandidates = (candidates: number) => boolean;

export interface CountedGearSetups {
	/** What a request sends of the gear set: the set's own gear alone when that is too many to run. */
	setups: readonly BulkGearSetup[];
	/** Every setup of the gear set, the ring enchants a request drops without Enchanting included. */
	count: number;
}

// Counted before any gear is built, since each slot multiplies the number: ten slots with two new enchants each make
// 59,049. Without Enchanting the preset ring enchants are counted and not built.
export const countedGearSetups = (
	player: Player<any>,
	gearSet: BulkGearSetPick,
	enchantPicks: readonly BulkEnchantPick[],
	isEnchanter: boolean,
	tooMany: TooManyCandidates,
): CountedGearSetups => {
	const { gear } = gearSet;
	const choices = enchantChoices(
		player,
		gear,
		enchantPicks.map(pick => pick.preset),
	);
	const withoutRings = choices.reduce((product, choice) => (isRing(choice) ? product : product * choice.items.length), 1);
	// By key, which reads two copies of one ring alike whichever finger has which enchant.
	const ringPairs = new Set(enchantVariants(gear, choices.filter(isRing)).map(builtGearKey)).size;
	const count = withoutRings * ringPairs;
	// A request's baseline is one of the setups it sends.
	const candidates = (isEnchanter ? count : withoutRings) - 1;
	return {
		setups: tooMany(candidates) ? [{ ...setupOf(gearSet, gear), unbuilt: candidates }] : bulkGearSetups(player, [gearSet], enchantPicks, isEnchanter),
		count,
	};
};

// Without Enchanting the request drops the ring enchants, so setups that become equal run as the first of them.
export const gearSetupsSentWith = (setups: readonly BulkGearSetup[], isEnchanter: boolean): BulkGearSetup[] =>
	firstOfEachKey(isEnchanter ? setups : setups.map(setup => ({ ...setup, gear: setup.gear.withoutEnchanting(), ownGear: setup.gear })));

// Equal for two setups that `gearSetupsSentWith` runs as one.
export const sentGearSetupKey = (setup: BulkGearSetup, isEnchanter: boolean): string =>
	gearSetupKey(isEnchanter ? setup : { gear: setup.gear.withoutEnchanting(), bonusStats: setup.bonusStats });

export const gearSetupLabel = (setup: BulkGearSetup): string => setup.gearSet || i18n.t('bulk_tab.results.current_gear');

// A Builds row's gear. A row with no setup holds the live gear: as worn on the reference row, and as the gem pre-pass
// regemmed it on the copy the reference request sends for that.
export const rowGearLabel = ({ gearSetup, gear }: Pick<BulkRankedResult, 'gearSetup' | 'gear'>, currentGear: Gear): string =>
	gearSetup ? gearSetupLabel(gearSetup) : i18n.t(gear.equals(currentGear) ? 'bulk_tab.results.current_gear' : 'bulk_tab.results.current_gear_regemmed');
