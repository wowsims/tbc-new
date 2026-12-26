import { GemColor, ItemRandomSuffix, ItemSlot, ItemSpec, Profession, PseudoStat, ScalingItemProperties } from '@generated/proto/common';
import { UIEnchant as Enchant, UIGem as Gem, UIItem as Item } from '@generated/proto/ui';

import { distinct } from '../utils/collections';
import { ActionId } from './action_id';
import { gemEligibleForSocket, gemMatchesSocket } from './gems';
import { enchantAppliesToItem } from './items';
import { Stats } from './stats';

export const getWeaponDPS = (item: Item, upgradeStep: 0): number => {
	const { weaponDamageMin, weaponDamageMax } = item.scalingOptions[upgradeStep];
	return (weaponDamageMin + weaponDamageMax) / 2 / (item.weaponSpeed || 1);
};

// A hand's weapon pseudo stats. The ranged hand's speed counts in attacks per second, the melee hands' in seconds.
const WEAPON_HAND_PSEUDO_STATS: Partial<Record<ItemSlot, { dps: PseudoStat; averageHit: PseudoStat; speed: PseudoStat; perAttack?: boolean }>> = {
	[ItemSlot.ItemSlotMainHand]: {
		dps: PseudoStat.PseudoStatMainHandDps,
		averageHit: PseudoStat.PseudoStatMainHandAverageHit,
		speed: PseudoStat.PseudoStatMainHandWeaponSpeed,
	},
	[ItemSlot.ItemSlotOffHand]: {
		dps: PseudoStat.PseudoStatOffHandDps,
		averageHit: PseudoStat.PseudoStatOffHandAverageHit,
		speed: PseudoStat.PseudoStatOffHandWeaponSpeed,
	},
	[ItemSlot.ItemSlotRanged]: {
		dps: PseudoStat.PseudoStatRangedDps,
		averageHit: PseudoStat.PseudoStatRangedAverageHit,
		speed: PseudoStat.PseudoStatRangedAttacksPerSecond,
		perAttack: true,
	},
};

// A hand's average hit and weapon speed share its DPS row's exclusion: stat weights solve the three from the same runs.
const EXCLUSION_PSEUDO_STATS = new Map(
	Object.values(WEAPON_HAND_PSEUDO_STATS).flatMap(hand => [
		[hand.averageHit, hand.dps],
		[hand.speed, hand.dps],
	]),
);
export const exclusionPseudoStat = (pseudoStat: PseudoStat): PseudoStat => EXCLUSION_PSEUDO_STATS.get(pseudoStat) ?? pseudoStat;

// The weights with each hand's average hit folded into its DPS at the speed of the weapon it holds: what a point of DPS
// is worth on that weapon, for a reader that weighs a weapon by its DPS alone. The speed weight has no place there.
export const withAverageHitInDps = (weights: Stats, weaponSpeedIn: (slot: ItemSlot) => number): Stats =>
	Object.entries(WEAPON_HAND_PSEUDO_STATS).reduce((merged, [slot, hand]) => {
		const speed = weaponSpeedIn(Number(slot) as ItemSlot);
		return speed ? merged.withPseudoStat(hand.dps, merged.getPseudoStat(hand.dps) + merged.getPseudoStat(hand.averageHit) * speed) : merged;
	}, weights);

// Damage added to each of a weapon's hits: its DPS at the weapon's speed, and the same damage as average hit.
export const weaponDamageStatsBySlot = (damagePerHit: number, weaponSpeed: number, slot: ItemSlot): Stats => {
	const hand = WEAPON_HAND_PSEUDO_STATS[slot];
	if (!hand || !weaponSpeed) return new Stats();
	return new Stats().withPseudoStat(hand.dps, damagePerHit / weaponSpeed).withPseudoStat(hand.averageHit, damagePerHit);
};

export const getWeaponStatsBySlot = (item: Item, slot: ItemSlot, upgradeStep: 0): Stats => {
	const hand = WEAPON_HAND_PSEUDO_STATS[slot];
	if (item.weaponSpeed > 0 && hand) {
		const { weaponDamageMin, weaponDamageMax } = item.scalingOptions[upgradeStep];
		const averageHit = (weaponDamageMin + weaponDamageMax) / 2;
		return weaponDamageStatsBySlot(averageHit, item.weaponSpeed, slot).withPseudoStat(hand.speed, hand.perAttack ? 1 / item.weaponSpeed : item.weaponSpeed);
	}
	return new Stats();
};

type EquippedItemOptions = {
	item: Item;
	enchant?: Enchant | null;
	gems?: Array<Gem | null>;
	randomSuffix?: ItemRandomSuffix | null;
};

/**
 * Represents an equipped item along with enchants/gems attached to it.
 *
 * This is an immutable type.
 */
export class EquippedItem {
	readonly _item: Item;
	readonly _randomSuffix: ItemRandomSuffix | null;
	readonly _enchant: Enchant | null;
	readonly _gems: Array<Gem | null>;

	readonly numPossibleSockets: number;

	constructor({ item, enchant, gems, randomSuffix }: EquippedItemOptions) {
		this._item = item;
		this._enchant = enchant || null;
		this._gems = gems || [];
		this._randomSuffix = randomSuffix || null;

		this.numPossibleSockets = this.numSockets();

		// Fill gems with null so we always have the same number of gems as gem slots.
		if (this._gems.length < this.numPossibleSockets) {
			this._gems = this._gems.concat(new Array(this.numPossibleSockets - this._gems.length).fill(null));
		}
	}

	get item(): Item {
		// Make a defensive copy
		return Item.clone(this._item);
	}

	get id(): number {
		return this._item.id;
	}

	get randomSuffix(): ItemRandomSuffix | null {
		return this._randomSuffix ? ItemRandomSuffix.clone(this._randomSuffix) : null;
	}
	get enchant(): Enchant | null {
		// Make a defensive copy
		return this._enchant ? Enchant.clone(this._enchant) : null;
	}
	get gems(): Array<Gem | null> {
		// Make a defensive copy
		return this._gems.map(gem => (gem == null ? null : Gem.clone(gem)));
	}
	get gemSockets(): Array<GemColor> {
		// Make a defensive copy
		return [...this._item.gemSockets];
	}
	get randomPropPoints(): number {
		return this.item.scalingOptions[0].randPropPoints || this.item.randPropPoints;
	}
	get ilvl(): number {
		return this.item.scalingOptions[0].ilvl;
	}

	getBaseScalingItemProperties(): ScalingItemProperties {
		return this._item.scalingOptions[0];
	}

	equals(other: EquippedItem, ignoreEnchants?: boolean, ignoreGems?: boolean) {
		if (this.id != other.id) return false;
		if (!Item.equals(this._item, other.item)) return false;

		if ((this._randomSuffix == null) != (other.randomSuffix == null)) return false;

		if (this._randomSuffix && other.randomSuffix && !ItemRandomSuffix.equals(this._randomSuffix, other.randomSuffix)) return false;

		if ((this._enchant == null) != (other.enchant == null) && !ignoreEnchants) return false;

		if (this._enchant && other.enchant && !Enchant.equals(this._enchant, other.enchant) && !ignoreEnchants) return false;

		if (this._gems.length != other.gems.length && !ignoreGems) return false;

		if (!ignoreGems) {
			for (let i = 0; i < this._gems.length; i++) {
				if ((this._gems[i] == null) != (other.gems[i] == null)) return false;

				if (this._gems[i] && other.gems[i] && !Gem.equals(this._gems[i]!, other.gems[i]!)) return false;
			}
		}

		return true;
	}

	/**
	 * Replaces the item and tries to keep the existing enchants/gems if possible. `enchantRows` are the rows that share the
	 * enchant's effect id: when the worn row does not fit the new item, the first of them that does takes its place.
	 */
	withItem(item: Item, enchantRows: ReadonlyArray<Enchant> = []): EquippedItem {
		const newEnchant = [this._enchant, ...enchantRows].find(row => row && enchantAppliesToItem(row, item)) ?? null;
		// Reorganize gems to match as many colors in the new item as possible.
		const newGems = new Array(item.gemSockets.length).fill(null);
		this._gems
			.slice(0, this._item.gemSockets.length)
			.filter(gem => gem != null)
			.forEach(gem => {
				const firstMatchingIndex = item.gemSockets.findIndex((socketColor, socketIdx) => !newGems[socketIdx] && gemMatchesSocket(gem!, socketColor));
				const firstEligibleIndex = item.gemSockets.findIndex(
					(socketColor, socketIdx) => !newGems[socketIdx] && gemEligibleForSocket(gem!, socketColor),
				);
				if (firstMatchingIndex != -1) {
					newGems[firstMatchingIndex] = gem;
				} else if (firstEligibleIndex != -1) {
					newGems[firstEligibleIndex] = gem;
				}
			});

		// Copy the extra socket gem directly.
		// if (this.couldHaveExtraSocket()) {
		// 	newGems.push(this._gems[this._gems.length - 1]);
		// }

		return new EquippedItem({
			item,
			enchant: newEnchant,
			gems: newGems,
		});
	}

	/**
	 * Returns a new EquippedItem with the given enchant applied.
	 */
	withEnchant(enchant: Enchant | null): EquippedItem {
		return new EquippedItem({
			item: this._item,
			enchant,
			gems: this._gems,
			randomSuffix: this._randomSuffix,
		});
	}

	/**
	 * Returns a new EquippedItem with the given gem socketed.
	 */
	private withGemHelper(gem: Gem | null, socketIdx: number): EquippedItem {
		if (this._gems.length <= socketIdx) {
			throw new Error('No gem socket with index ' + socketIdx);
		}

		const newGems = this._gems.slice();
		newGems[socketIdx] = gem;

		return new EquippedItem({
			item: this._item,
			enchant: this._enchant,
			gems: newGems,
			randomSuffix: this._randomSuffix,
		});
	}

	/**
	 * Returns a new EquippedItem with the given gem socketed.
	 *
	 * Also ensures validity of the item on its own. Currently this just means enforcing unique gems.
	 */
	withGem(gem: Gem | null, socketIdx: number): EquippedItem {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		let curItem: EquippedItem | null = this;

		if (gem && gem.unique) {
			curItem = curItem.removeGemsWithId(gem.id);
		}

		return curItem.withGemHelper(gem, socketIdx);
	}

	removeGemsWithId(gemId: number): EquippedItem {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		let curItem: EquippedItem | null = this;
		// Remove any currently socketed identical gems.
		for (let i = 0; i < curItem._gems.length; i++) {
			if (curItem._gems[i]?.id == gemId) {
				curItem = curItem.withGemHelper(null, i);
			}
		}
		return curItem;
	}

	removeAllGems(): EquippedItem {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		let curItem: EquippedItem | null = this;

		for (let i = 0; i < curItem._gems.length; i++) {
			curItem = curItem.withGemHelper(null, i);
		}

		return curItem;
	}

	withRandomSuffix(randomSuffix: ItemRandomSuffix | null): EquippedItem {
		return new EquippedItem({
			item: this._item,
			enchant: this._enchant,
			gems: this._gems,
			randomSuffix,
		});
	}

	withDynamicStats() {
		const item = this.item;
		const scalingOptions = item.scalingOptions[0];

		item.stats = new Stats().asProtoArray().map((_, index) => scalingOptions.stats[index] || 0);
		item.weaponDamageMin = scalingOptions.weaponDamageMin;
		item.weaponDamageMax = scalingOptions.weaponDamageMax;
		item.randPropPoints = scalingOptions.randPropPoints;

		if (this._randomSuffix) {
			item.stats = item.stats.map((stat, index) =>
				this._randomSuffix!.stats[index] > 0 ? Math.floor((this._randomSuffix!.stats[index] * item.randPropPoints) / 10000) : stat,
			);
		}

		return new EquippedItem({
			item,
			enchant: this._enchant,
			gems: this._gems,
			randomSuffix: this._randomSuffix,
		});
	}

	// Returns calculated stats
	// if slot is provided it will include slot specific stats like weapon DPS
	calcStats(slot?: ItemSlot): Stats {
		const item = this.item;
		let stats = new Stats(item.stats);
		if (typeof slot === 'number') stats = stats.add(getWeaponStatsBySlot(item, slot, 0));
		return stats;
	}

	asActionId(): ActionId {
		return ActionId.fromItemId(this._item.id, undefined, this._randomSuffix?.id || undefined);
	}

	asSpec(): ItemSpec {
		return ItemSpec.create({
			id: this._item.id,
			randomSuffix: this._randomSuffix?.id,
			enchant: this._enchant?.effectId,
			gems: this._gems.map(gem => gem?.id || 0),
		});
	}

	meetsSocketBonus(): boolean {
		return this._item.gemSockets.every((socketColor, i) => this._gems[i] && gemMatchesSocket(this._gems[i]!, socketColor));
	}

	socketBonusStats(): Stats {
		if (this.meetsSocketBonus()) {
			return new Stats(this._item.socketBonus);
		} else {
			return new Stats();
		}
	}

	numSockets(): number {
		return this._item.gemSockets.length;
	}

	numSocketsOfColor(color: GemColor | null): number {
		let numSockets = 0;

		for (const socketColor of this._item.gemSockets) {
			if (socketColor == color) {
				numSockets += 1;
			}
		}

		return numSockets;
	}

	hasRandomSuffixOptions(): boolean {
		return !!this._item.randomSuffixOptions.length;
	}

	hasSocketedGem(socketIdx: number): boolean {
		return this._gems[socketIdx] != null;
	}

	allSocketColors(): Array<GemColor> {
		return this._item.gemSockets;
	}
	curSocketColors(): Array<GemColor> {
		return this._item.gemSockets;
	}

	curGems(): Array<Gem | null> {
		return this._gems;
	}
	curEquippedGems(): Array<Gem> {
		return this.curGems().filter(g => g != null) as Array<Gem>;
	}

	getProfessionRequirements(): Array<Profession> {
		const profs: Array<Profession> = [];
		if (this._item.requiredProfession != Profession.ProfessionUnknown) {
			profs.push(this._item.requiredProfession);
		}
		if (this._enchant != null && this._enchant.requiredProfession != Profession.ProfessionUnknown) {
			profs.push(this._enchant.requiredProfession);
		}
		this._gems.forEach(gem => {
			if (gem != null && gem.requiredProfession != Profession.ProfessionUnknown) {
				profs.push(gem.requiredProfession);
			}
		});
		return distinct(profs);
	}
	getFailedProfessionRequirements(professions: Array<Profession>): Array<Item | Gem | Enchant> {
		const failed: Array<Item | Gem | Enchant> = [];
		if (this._item.requiredProfession != Profession.ProfessionUnknown && !professions.includes(this._item.requiredProfession)) {
			failed.push(this._item);
		}
		if (
			this._enchant != null &&
			this._enchant.requiredProfession != Profession.ProfessionUnknown &&
			!professions.includes(this._enchant.requiredProfession)
		) {
			failed.push(this._enchant);
		}
		this._gems.forEach(gem => {
			if (gem != null && gem.requiredProfession != Profession.ProfessionUnknown && !professions.includes(gem.requiredProfession)) {
				failed.push(gem);
			}
		});
		return failed;
	}
}
