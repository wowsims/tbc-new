// Which consumables the settings offer a player, from the fields db.json carries for each. `Player.getConsumes(true)`
// sends the potions and conjured items this finds, so it sits below the view layer.
import { Class, ConsumableType, type ConsumesSpec, HandType, ItemSlot, MobType, Profession, Spec, Stat, WeaponType } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import { ResourceType } from '@generated/proto/spell';
import type { UIItem as Item } from '@generated/proto/ui';

import type { StoreField } from '../hooks/useStoreField';
import type { Player, SpecConfigData } from '../player/player';
import type { Database } from '../proto/database';
import type { Gear, ItemSwapGear } from '../proto/gear';
import { Stats } from '../proto/stats';
import { consumableStatCosts, restoredAmounts } from './consumable_restores';
import { armorAsItemArmor, itemArmorFactor } from './item_armor';

export interface ConsumableOption {
	value: number;
	stats: Array<Stat>;
	showWhen?: (player: Player<any>) => boolean;
}

// The pickers' minimum level by type, where the filters set none.
const DEFAULT_MIN_CONSUMABLE_LVL: Partial<Record<ConsumableType, number>> = {
	[ConsumableType.ConsumableTypePotion]: 55,
	[ConsumableType.ConsumableTypeConjured]: 55,
	[ConsumableType.ConsumableTypeBattleElixir]: 45,
	[ConsumableType.ConsumableTypeGuardianElixir]: 45,
	[ConsumableType.ConsumableTypeFood]: 55,
	[ConsumableType.ConsumableTypeScroll]: 60,
	[ConsumableType.ConsumableTypeExplosive]: 57,
};
export const defaultMinConsumableLvl = (type: ConsumableType): number => DEFAULT_MIN_CONSUMABLE_LVL[type] ?? 50;

const MIGHTY_RAGE_POTION = 13442;
const NIGHTMARE_SEED = 22797;

/** Whether the player can use it: the class, race and profession the game files name, and the rules they leave out. */
export function consumableAllowed({ id, classAllowlist, raceAllowlist, requiredProfession }: Consumable, player: Player<any>): boolean {
	// A bear has a rage bar too.
	const rageForABear = id === MIGHTY_RAGE_POTION && player.getSpec() === Spec.SpecFeralBearDruid;
	if (classAllowlist.length && !classAllowlist.includes(player.getClass()) && !rageForABear) return false;
	if (raceAllowlist.length && !raceAllowlist.includes(player.getRace())) return false;
	if (requiredProfession !== Profession.ProfessionUnknown && !player.hasProfession(requiredProfession)) return false;
	return id !== NIGHTMARE_SEED || player.getPlayerSpec().isTankSpec;
}

const hasMana = (player: Player<any>): boolean => ![Class.ClassRogue, Class.ClassWarrior].includes(player.getClass());

/** Whether it fills a power bar the player has. The game files name the classes that can use one for rage or energy. */
export const fillsPowerBar = ({ effectIds }: Consumable, player: Player<any>, db: Database): boolean =>
	effectIds.some(effectId => {
		const restored = db.getSpellEffect(effectId)?.miscValue0;
		if (restored?.oneofKind !== 'resourceType' || restored.resourceType === ResourceType.ResourceTypeHealth) return false;
		return restored.resourceType !== ResourceType.ResourceTypeMana || hasMana(player);
	});

const statsCache = new WeakMap<Consumable, Array<Stat>>();

/**
 * The stats that make the consumable worth a spec's while: those it or the enchant it puts on a weapon grants, against
 * some mob types alone too, and those of the bar it fills. Empty for one that deals damage or has another effect.
 */
export function consumableStats(consumable: Consumable, db: Database): Array<Stat> {
	const cached = statsCache.get(consumable);
	if (cached) return cached;
	const stats = new Set<Stat>();
	if (!consumable.damages) {
		const { temporaryEnchant, mobTypeStats } = consumable;
		for (const granted of [consumable.stats, temporaryEnchant?.stats ?? []]) {
			granted.forEach((amount, stat) => amount > 0 && stats.add(stat));
		}
		for (const bonus of mobTypeStats) Object.keys(bonus.stats).forEach(stat => stats.add(Number(stat)));
		if (temporaryEnchant?.weaponDamage || stats.has(Stat.StatPhysicalDamage)) stats.add(Stat.StatAttackPower);
		for (const effectId of consumable.effectIds) {
			const restored = db.getSpellEffect(effectId)?.miscValue0;
			if (restored?.oneofKind !== 'resourceType') continue;
			if (restored.resourceType === ResourceType.ResourceTypeMana) [Stat.StatMana, Stat.StatMP5, Stat.StatIntellect].forEach(stat => stats.add(stat));
			else if (restored.resourceType === ResourceType.ResourceTypeHealth) stats.add(Stat.StatHealth);
		}
		if (stats.has(Stat.StatHealth)) stats.add(Stat.StatStamina);
	}
	const list = [...stats];
	statsCache.set(consumable, list);
	return list;
}

// The bit of an equipped weapon in a temporary enchant's weapon subclass mask (the game files' ItemSubclassWeapon).
const clientWeaponSubclass = (item: Item): number | undefined => {
	const twoHand = item.handType === HandType.HandTypeTwoHand;
	switch (item.weaponType) {
		case WeaponType.WeaponTypeAxe:
			return twoHand ? 1 : 0;
		case WeaponType.WeaponTypeMace:
			return twoHand ? 5 : 4;
		case WeaponType.WeaponTypeSword:
			return twoHand ? 8 : 7;
		case WeaponType.WeaponTypePolearm:
			return 6;
		case WeaponType.WeaponTypeStaff:
			return 10;
		case WeaponType.WeaponTypeFist:
			return 13;
		case WeaponType.WeaponTypeDagger:
			return 15;
		default:
			return undefined;
	}
};

/**
 * Whether the item in a hand takes the stone, oil or poison. An oil's mask names the inventory types a weapon in a hand
 * has, so it fits every weapon and no shield or held item.
 */
export function handTakesImbue({ weaponSubclassMask }: Consumable, item: Item | undefined): boolean {
	const subclass = item && clientWeaponSubclass(item);
	return subclass !== undefined && (weaponSubclassMask === 0 || (weaponSubclassMask & (1 << subclass)) !== 0);
}

/** The consumables without the imbues that the weapon in their hand, worn or in the swap set, does not take. The sim ignores those. */
export function withoutUnfitImbues(consumes: ConsumesSpec, gear: Gear, swapGear: ItemSwapGear, db: Database): ConsumesSpec {
	const fitting = (imbueId: number, set: Gear | ItemSwapGear, hand: ItemSlot) => {
		const imbue = db.getConsumable(imbueId);
		return imbue && handTakesImbue(imbue, set.getEquippedItem(hand)?.item) ? imbueId : 0;
	};
	return {
		...consumes,
		mhImbueId: fitting(consumes.mhImbueId, gear, ItemSlot.ItemSlotMainHand),
		ohImbueId: fitting(consumes.ohImbueId, gear, ItemSlot.ItemSlotOffHand),
		swapMhImbueId: fitting(consumes.swapMhImbueId, swapGear, ItemSlot.ItemSlotMainHand),
		swapOhImbueId: fitting(consumes.swapOhImbueId, swapGear, ItemSlot.ItemSlotOffHand),
	};
}

/** An explosive with a cooldown of its own, a sapper, is used beside the picked one. */
export const explosiveUsedBeside = ({ itemEffects }: Consumable): boolean =>
	itemEffects.some(({ effect }) => effect.oneofKind === 'onUse' && effect.onUse.cooldownMs > 0);

// The types that exist to grant a stat: one granting none does nothing in the sim.
const STAT_TYPES = [
	ConsumableType.ConsumableTypeFlask,
	ConsumableType.ConsumableTypeBattleElixir,
	ConsumableType.ConsumableTypeGuardianElixir,
	ConsumableType.ConsumableTypeFood,
	ConsumableType.ConsumableTypePetFood,
	ConsumableType.ConsumableTypeScroll,
];

/** The stats a spec weighs its potions, flasks, elixirs and food by. */
export const ownConsumableStats = ({ consumableStats, epStats }: Pick<SpecConfigData<any>, 'consumableStats' | 'epStats'>): Array<Stat> => [
	...(consumableStats ?? []),
	...epStats,
];

/** Whether a consumable that goes by these stats does something for a spec that is shown those. */
export function grantsAnyOf(type: ConsumableType, stats: ReadonlyArray<Stat>, shown: ReadonlySet<Stat>): boolean {
	if (!stats.length) return !STAT_TYPES.includes(type);
	const resistances = [Stat.StatArcaneResistance, Stat.StatFireResistance, Stat.StatFrostResistance, Stat.StatNatureResistance, Stat.StatShadowResistance];
	return stats.some(stat => shown.has(stat) || (shown.has(Stat.StatStamina) && resistances.includes(stat)));
}

// Keeps only the options whose stats matter to this spec — the same filter the settings pickers
// apply (relevantStatOptions), expressed against the domain-layer slice of the spec config.
export function relevantConsumableOptions<SpecType extends Spec, Option extends ConsumableOption>(
	options: ReadonlyArray<Option>,
	specConfig: SpecConfigData<SpecType>,
): Array<Option> {
	const displayStatSet = new Set((specConfig.displayStats ?? []).map(us => (us.hasRootStat() ? us.getRootStat() : us.getPseudoStat())));
	const include = specConfig.includeBuffDebuffInputs ?? [];
	const exclude = specConfig.excludeBuffDebuffInputs ?? [];

	return options
		.filter(
			option =>
				option.stats.length === 0 ||
				option.stats.some(stat => displayStatSet.has(stat)) ||
				option.stats.some(stat => specConfig.epStats.includes(stat)) ||
				option.stats.some(stat => include.includes(stat)),
		)
		.filter(option => !option.stats.some(stat => exclude.includes(stat)));
}

// What the pickers order consumables by: the EP weights, how many times they count item armor, the target's mob type,
// which decides the stats a consumable grants only against some, whether the player tanks and whether it has mana to
// restore.
export interface ConsumableOrder {
	weights: Stats;
	armorFactor: number;
	mobType: MobType | undefined;
	tank: boolean;
	mana: boolean;
}

export const consumableOrderOf = (player: Player<any>): ConsumableOrder => ({
	weights: player.getEpWeights(),
	armorFactor: itemArmorFactor(player),
	mobType: player.sim.encounter.getTarget(0)?.mobType,
	tank: player.getPlayerSpec().isTankSpec,
	mana: hasMana(player),
});

// The store fields consumableOrderOf reads.
export const CONSUMABLE_ORDER_FIELDS: ReadonlyArray<StoreField> = ['epWeights', 'talentsString', 'encounter:targets'];

// The stats the consumable or the enchant it puts on a weapon grants against a target of the mob type.
const statsAgainst = ({ stats, temporaryEnchant, mobTypeStats }: Consumable, mobType: MobType | undefined): Stats => {
	let granted = new Stats(stats).add(new Stats(temporaryEnchant?.stats));
	if (temporaryEnchant?.weaponDamage) granted = granted.addStat(Stat.StatPhysicalDamage, temporaryEnchant.weaponDamage);
	for (const bonus of mobTypeStats) {
		if (mobType === undefined || !bonus.mobTypes.includes(mobType)) continue;
		for (const [stat, amount] of Object.entries(bonus.stats)) granted = granted.addStat(Number(stat), amount);
	}
	return granted;
};

// What a list shows first. What a mana potion is worth beside a stat no weight says, and health is of use to a tank
// alone: its healthstone stands before the other conjured items, but its armor potion before those that heal.
enum Rank {
	Rest,
	Health,
	Stats,
	Power,
	Healthstone,
}

const rankOf = (type: ConsumableType, grants: boolean, { health, power }: ReturnType<typeof restoredAmounts>, tank: boolean): Rank => {
	if (grants) return Rank.Stats;
	if (health && tank) return type === ConsumableType.ConsumableTypeConjured ? Rank.Healthstone : Rank.Health;
	if (power) return Rank.Power;
	return health ? Rank.Health : Rank.Rest;
};

// The items in the order of their rank. Those that grant a stat go by the EP their consumables' stats add at the order's
// weights, highest first, and those that restore by how much, after which come those that take a stat the player weighs.
export function orderedByEp<T>(
	items: ReadonlyArray<T>,
	consumableOf: (item: T) => Consumable,
	{ weights, armorFactor, mobType, tank, mana }: ConsumableOrder,
): Array<T> {
	return items
		.map(item => {
			const consumable = consumableOf(item);
			const stats = statsAgainst(consumable, mobType);
			const grants = stats.asProtoArray().some(value => value > 0);
			const amounts = restoredAmounts(consumable, mana);
			const rank = rankOf(consumable.type, grants, amounts, tank);
			return {
				item,
				consumable,
				rank,
				ep: grants ? armorAsItemArmor(stats, armorFactor).computeEP(weights) : 0,
				costs: !grants && consumableStatCosts(consumable).computeEP(weights) < 0,
				restored: grants ? 0 : rank === Rank.Power ? amounts.power : amounts.health,
			};
		})
		.sort(
			(a, b) =>
				b.rank - a.rank ||
				b.ep - a.ep ||
				Number(a.costs) - Number(b.costs) ||
				b.restored - a.restored ||
				b.consumable.lvl - a.consumable.lvl ||
				// The older item, such as Super Mana Potion before those that came with later zones.
				a.consumable.id - b.consumable.id,
		)
		.map(({ item }) => item);
}

/**
 * The potions and conjured items a sim request lists for the rotation to reach: those the pickers offer the spec before
 * any filter is set.
 */
export function usableOnUseIds(player: Player<any>, db: Database): { potions: Array<number>; conjuredItems: Array<number> } {
	const specConfig = player.getSpecConfig();
	const own = new Set(ownConsumableStats(specConfig));
	const usable = (type: ConsumableType) =>
		db
			.getConsumablesByType(type)
			.filter(consumable => (consumable.anyLevel || consumable.lvl >= defaultMinConsumableLvl(type)) && consumableAllowed(consumable, player));
	const conjured = usable(ConsumableType.ConsumableTypeConjured).map(consumable => ({ value: consumable.id, stats: consumableStats(consumable, db) }));
	return {
		potions: usable(ConsumableType.ConsumableTypePotion)
			.filter(consumable => grantsAnyOf(consumable.type, consumableStats(consumable, db), own))
			.map(({ id }) => id),
		conjuredItems: relevantConsumableOptions(conjured, specConfig).map(({ value }) => value),
	};
}
