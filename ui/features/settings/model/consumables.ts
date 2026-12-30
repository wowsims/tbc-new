import type { IconEnumValueConfig } from '@features/inputs/configs';
import { makeBooleanConsumeInput } from '@features/inputs/icon_inputs';
import * as InputHelpers from '@features/inputs/input_helpers';
import type { StatFilterScope } from '@features/stat-filters/model/stat_filters';
import { Class, ConsumableType, ConsumesSpec, Drums, ItemSlot, Spec, Stat, TristateEffect } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import type { UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translateStat } from '@i18n/localization';
import type { StoreField } from '@sim/hooks/useStoreField';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { Database } from '@sim/proto/database';
import { UnitStat } from '@sim/proto/stats';
import {
	consumableAllowed,
	type ConsumableOption,
	consumableOrderOf,
	consumableStats,
	explosiveUsedBeside,
	grantsAnyOf,
	handTakesImbue,
	orderedByEp,
	ownConsumableStats,
	relevantConsumableOptions,
} from '@sim/settings/consumables';
import { type ImbueField, shamanImbue } from '@sim/settings/shaman_imbue';
import { pushTo } from '@sim/utils/collections';
import { memoLast } from '@sim/utils/misc';

export interface ConsumableStatOption extends ConsumableOption {
	actionId: ActionId;
	// Orders the option by its EP. A list whose options have none keeps its own order.
	consumable?: Consumable;
}

// `raid:partyBuffs` because Windfury Totem hides the main-hand imbues, `itemSwap` because the swap imbues follow the swap
// weapons, `specOptions` because the shaman's own imbues hide or overwrite them.
export const CONSUMABLE_PICKER_FIELDS: ReadonlyArray<StoreField> = [
	'consumables',
	'gear',
	'itemSwap',
	'profession1',
	'profession2',
	'race',
	'specOptions',
	'epWeights',
	'raid:partyBuffs',
	'sim:filters',
];

// The scrolls also follow the raid buffs, which overwrite them.
const SCROLL_PICKER_FIELDS: ReadonlyArray<StoreField> = [...CONSUMABLE_PICKER_FIELDS, 'raid:buffs'];

///////////////////////////////////////////////////////////////////////////
//                               STAT FILTER
///////////////////////////////////////////////////////////////////////////

// The universe adds every stat a consumable grants to the spec's own. An own stat no consumable grants stays in it, so
// the defaults show in full.
export const consumableFilterScope = (player: Player<any>, db: Database): StatFilterScope => {
	const own = new Set(ownConsumableStats(player.getSpecConfig()));
	const pool = new Set<number>([...own, ...DRUMS_CONFIG.flatMap(({ stats }) => stats)]);
	for (const consumable of db.getConsumables()) consumableStats(consumable, db).forEach(stat => pool.add(stat));
	return {
		defaults: [...own].map(stat => UnitStat.fromStat(stat)),
		universe: UnitStat.getAll().filter(unitStat => unitStat.isStat() && pool.has(unitStat.getStat())),
	};
};

const readFilterStats = memoLast<ReadonlySet<Stat> | undefined>();

// The stats the consumables filter shows, or undefined while the player has not set it.
const filterStats = (player: Player<any>): ReadonlySet<Stat> | undefined => {
	const selection = player.sim.store.getState().sim.filters.statFilters?.consumables;
	return readFilterStats(
		[selection],
		() => selection && new Set(selection.stats.flatMap(({ unitStat }) => (unitStat.oneofKind === 'stat' ? [unitStat.stat] : []))),
	);
};

type Relevance = (value: number, player: Player<any>) => boolean;

const belowMinLvl = ({ lvl, type, anyLevel }: Consumable, player: Player<any>): boolean => !anyLevel && lvl < player.sim.getMinConsumableLvl(type);

// The levels only trim what the stats offer, so a picked consumable below them stays in view like one with its stats hidden.
const atLevel =
	(db: Database, relevant: Relevance): Relevance =>
	(value, player) =>
		!belowMinLvl(db.getConsumable(value)!, player) && relevant(value, player);

// A potion, flask, elixir or food is relevant by the stats the filter shows, or by the spec's own while it is unset.
export const databaseRelevance = (db: Database): Relevance => {
	const relevant = memoLast<Map<number, boolean>>();
	return atLevel(db, (value, player) => {
		const shown = filterStats(player);
		const known = relevant([shown], () => new Map());
		let result = known.get(value);
		if (result === undefined) {
			const consumable = db.getConsumable(value)!;
			result = grantsAnyOf(consumable.type, consumableStats(consumable, db), shown ?? new Set(ownConsumableStats(player.getSpecConfig())));
			known.set(value, result);
		}
		return result;
	});
};

// The foods that grant as much or more of every stat each food does, and more of one.
const upgradesOf = (foods: ReadonlyArray<Consumable>): Map<number, Array<number>> => {
	const atLeast = (a: Consumable, b: Consumable) => b.stats.every((amount, stat) => (a.stats[stat] ?? 0) >= amount);
	return new Map(foods.map(food => [food.id, foods.filter(other => atLeast(other, food) && !atLeast(food, other)).map(({ id }) => id)]));
};

// The foods also leave out one that another offered food beats, until the filters show all food.
export const foodRelevance = (db: Database): Relevance => {
	const relevant = databaseRelevance(db);
	const upgrades = upgradesOf(db.getConsumablesByType(ConsumableType.ConsumableTypeFood));
	return (value, player) =>
		relevant(value, player) && (player.sim.store.getState().sim.filters.showAllFood || !upgrades.get(value)!.some(upgrade => relevant(upgrade, player)));
};

// A listed option also follows the stats the spec only displays. The filter's defaults leave those out, so an option
// the spec lists for one of them alone stays whatever the filter shows.
export const listedRelevance = (options: ReadonlyArray<ConsumableOption>, player: Player<any>): Relevance => {
	const own = ownConsumableStats(player.getSpecConfig());
	const listed = new Set(relevantConsumableOptions([...options], player.getSpecConfig()));
	const byValue = new Map(
		options.map(option => [option.value, { option, unfiltered: listed.has(option) && !option.stats.some(stat => own.includes(stat)) }]),
	);
	return (value, player) => {
		const { option, unfiltered } = byValue.get(value)!;
		const shown = filterStats(player);
		return unfiltered || (shown ? option.stats.some(stat => shown.has(stat)) : listed.has(option));
	};
};

///////////////////////////////////////////////////////////////////////////
//                                 INPUTS
///////////////////////////////////////////////////////////////////////////

export interface ConsumableInputOptions {
	consumesFieldName: keyof ConsumesSpec;
	tooltip?: string;
	showWhen?: (player: Player<any>) => boolean;
	overwritten?: InputHelpers.TypedIconEnumPickerConfig<Player<any>, number>['overwritten'];
	// Lists the options with the higher rank first, before the EP they add.
	rankOf?: (consumable: Consumable) => number;
}

type PickedOption = Pick<ConsumableStatOption, 'value' | 'actionId' | 'showWhen' | 'consumable'>;

export const makeConsumableInput = (consumables: ReadonlyArray<PickedOption>, relevant: Relevance, options: ConsumableInputOptions) => {
	const { consumesFieldName } = options;
	return consumablePicker(
		consumables,
		relevant,
		options,
		consumes => consumes[consumesFieldName] as number,
		(consumes, newValue) => {
			const newConsumes = { ...consumes, [consumesFieldName]: newValue };
			if (consumesFieldName === 'flaskId' && newValue !== 0) {
				newConsumes.guardianElixirId = 0;
				newConsumes.battleElixirId = 0;
			}
			if ((consumesFieldName === 'battleElixirId' || consumesFieldName === 'guardianElixirId') && newValue !== 0) {
				newConsumes.flaskId = 0;
			}
			return newConsumes;
		},
	);
};

// The class, race, gear and professions decide whether a consumable is offered at all. The stats only trim what is
// offered: a consumable already picked stays offered with its stats hidden, marked as kept.
function consumablePicker(
	consumables: ReadonlyArray<PickedOption>,
	relevant: Relevance,
	{ tooltip, showWhen, overwritten, rankOf = () => 0 }: Omit<ConsumableInputOptions, 'consumesFieldName'>,
	pickOf: (consumes: ConsumesSpec) => number,
	withPick: (consumes: ConsumesSpec, newValue: number) => ConsumesSpec,
): InputHelpers.TypedIconEnumPickerConfig<Player<any>, number> {
	const byId = new Map(consumables.map(option => [option.value, option]));
	const getValue = (player: Player<any>) => pickOf(player.getConsumes());
	const values: Array<IconEnumValueConfig<Player<any>, number>> = consumables.map(({ value, actionId, showWhen: available }) => ({
		value,
		actionId,
		showWhen: player => (!available || available(player)) && (relevant(value, player) || getValue(player) === value),
	}));
	const none: IconEnumValueConfig<Player<any>, number> = { value: 0, tooltip: i18n.t('common.none') };
	const ordered = memoLast<Array<IconEnumValueConfig<Player<any>, number>>>();
	const byEp = consumables.length > 0 && consumables.every(({ consumable }) => consumable);
	return {
		type: 'iconEnum',
		tooltip,
		values: player => {
			if (!byEp) return [none, ...values];
			const order = consumableOrderOf(player);
			const consumableOf = ({ value }: { value: number }) => byId.get(value)!.consumable!;
			return ordered([order.weights, order.armorFactor, order.mobType], () => [
				none,
				...orderedByEp(values, consumableOf, order).sort((a, b) => rankOf(consumableOf(b)) - rankOf(consumableOf(a))),
			]);
		},
		equals: (a, b) => a === b,
		zeroValue: 0,
		storeField: CONSUMABLE_PICKER_FIELDS,
		showWhen: player => (!showWhen || showWhen(player)) && values.some(value => value.showWhen!(player)),
		// A saved id that is not in the list stays set, with nothing to mark.
		keptBy: (player, value) => byId.has(value) && !relevant(value, player),
		overwritten,
		getValue,
		setValue: (player, newValue) => player.setConsumes(withPick(player.getConsumes(), newValue)),
	};
}

/** The options of one type, each offered while the player can use it. */
export const consumableOptions = (
	db: Database,
	type: ConsumableType,
	offered: (consumable: Consumable, player: Player<any>) => boolean = () => true,
): Array<ConsumableStatOption> =>
	db.getConsumablesByType(type).map(consumable => ({
		value: consumable.id,
		actionId: ActionId.fromItemId(consumable.id),
		stats: consumableStats(consumable, db),
		consumable,
		showWhen: player => consumableAllowed(consumable, player) && offered(consumable, player),
	}));

/** The relevance of the options that go by the stats the spec displays or includes too. */
export const optionRelevance = (db: Database, options: ReadonlyArray<ConsumableOption>, player: Player<any>): Relevance =>
	atLevel(db, listedRelevance(options, player));

export type ConsumeToggle = InputHelpers.TypedIconPickerConfig<Player<any>, boolean> & { consumable: Consumable };

// A consumable picked any number at a time into the spec's extra ids.
const makeExtraToggle = (consumable: Consumable, relevant: Relevance): ConsumeToggle => {
	const picked = (player: Player<any>) => player.getConsumes().extraIds.includes(consumable.id);
	return {
		consumable,
		type: 'icon',
		actionId: ActionId.fromItemId(consumable.id),
		states: 2,
		storeField: CONSUMABLE_PICKER_FIELDS,
		showWhen: player => consumableAllowed(consumable, player) && (relevant(consumable.id, player) || picked(player)),
		keptBy: (player, value) => value && !relevant(consumable.id, player),
		getValue: picked,
		setValue: (player, newValue) => {
			const consumes = player.getConsumes();
			const others = consumes.extraIds.filter(id => id !== consumable.id);
			player.setConsumes({ ...consumes, extraIds: newValue ? [...others, consumable.id] : others });
		},
	};
};

// One that grants a stat. While the filter is unset it is offered when the player's EP weights count that stat.
const weighedRelevance = (db: Database): Relevance =>
	atLevel(db, (value, player) => {
		const stats = consumableStats(db.getConsumable(value)!, db);
		const shown = filterStats(player);
		return !stats.length || stats.some(stat => shown?.has(stat) ?? player.getEpWeights().getStat(stat) > 0);
	});

const TOGGLED_TYPES = [
	ConsumableType.ConsumableTypeOther,
	ConsumableType.ConsumableTypeUnknown,
	ConsumableType.ConsumableTypeHerb,
	ConsumableType.ConsumableTypeBandage,
	ConsumableType.ConsumableTypeDevice,
];

/** One pick per exclusive group of scrolls, the ranks of one stat, in the order of the stats. */
export const scrollInputs = (db: Database) => {
	const groups = new Map<string, Array<ConsumableStatOption>>();
	for (const scroll of consumableOptions(db, ConsumableType.ConsumableTypeScroll)) pushTo(groups, scroll.consumable!.groupKey, scroll);
	const relevant = weighedRelevance(db);
	return [...groups.values()]
		.sort(([a], [b]) => (a.stats[0] ?? 0) - (b.stats[0] ?? 0))
		.map(ranks => {
			const ids = new Set(ranks.map(({ value }) => value));
			const picker = consumablePicker(
				ranks,
				relevant,
				{ tooltip: ranks[0].consumable!.groupName, overwritten: overwrittenByBuff },
				consumes => consumes.extraIds.find(id => ids.has(id)) ?? 0,
				(consumes, newValue) => ({
					...consumes,
					extraIds: [...consumes.extraIds.filter(id => !ids.has(id)), ...(newValue ? [newValue] : [])],
				}),
			);
			return { ...picker, storeField: SCROLL_PICKER_FIELDS };
		});
};

/** Everything with no picker of its own. */
export const otherToggles = (db: Database) => {
	const relevant = weighedRelevance(db);
	return TOGGLED_TYPES.flatMap(type => db.getConsumablesByType(type)).map(consumable => makeExtraToggle(consumable, relevant));
};
/** The sappers, used beside the picked explosive. */
export const sapperToggles = (db: Database) => {
	const relevant = atLevel(db, () => true);
	return db
		.getConsumablesByType(ConsumableType.ConsumableTypeExplosive)
		.filter(explosiveUsedBeside)
		.map(sapper => makeExtraToggle(sapper, relevant));
};

///////////////////////////////////////////////////////////////////////////
//                               OVERWRITTEN
///////////////////////////////////////////////////////////////////////////

export type Overwritten = NonNullable<ReturnType<NonNullable<ConsumableInputOptions['overwritten']>>>;

// The raid buffs of the sim's `StatBuffCategory` (sim/core/buffs.go), where only the strongest source of a stat counts,
// with the stat and the amount each bids. Every mage turns Arcane Brilliance on, whatever the raid buffs say
// (sim/mage/mage.go).
export const OVERWRITING_BUFFS: ReadonlyArray<{ name: string; stat: Stat; amount: number; on: (player: Player<any>) => boolean }> = [
	{
		name: 'Arcane Brilliance',
		stat: Stat.StatIntellect,
		amount: 40,
		on: player => player.getClass() === Class.ClassMage || !!player.getRaid()?.getBuffs().arcaneBrilliance,
	},
	{ name: 'Divine Spirit', stat: Stat.StatSpirit, amount: 50, on: player => !!player.getRaid()?.getBuffs().divineSpirit },
];

// The raid buff that is on and gives as much of the scroll's stat.
const coveringBuff = (player: Player<any>, id: number) => {
	const stats = Database.getSync().getConsumable(id)?.stats;
	return stats && OVERWRITING_BUFFS.find(({ stat, amount, on }) => stats[stat] > 0 && stats[stat] <= amount && on(player));
};

function overwrittenByBuff(player: Player<any>, id: number): Overwritten | undefined {
	const buff = coveringBuff(player, id);
	return buff && { tooltip: i18n.t('settings_tab.consumables.overwritten_tooltip', { stats: translateStat(buff.stat), name: buff.name }), partly: false };
}

/** The name of the raid buff that gives as much as any of the scrolls. Undefined where one of them would add to it. */
export const coverOf = (player: Player<any>, scrolls: ReadonlyArray<number>): string | undefined => {
	const buffs = scrolls.map(id => coveringBuff(player, id)?.name);
	return buffs.every(Boolean) ? buffs[0] : undefined;
};

///////////////////////////////////////////////////////////////////////////
//                               WEAPON IMBUES
///////////////////////////////////////////////////////////////////////////

type WeaponOf = (player: Player<any>) => Item | undefined;

const mainHand: WeaponOf = player => player.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item;
const offHand: WeaponOf = player => player.getEquippedItem(ItemSlot.ItemSlotOffHand)?.item;
const swapMainHand: WeaponOf = player => player.itemSwapSettings.getItem(ItemSlot.ItemSlotMainHand)?.item;
const swapOffHand: WeaponOf = player => player.itemSwapSettings.getItem(ItemSlot.ItemSlotOffHand)?.item;
const WEAPONS: Record<ImbueField, WeaponOf> = { mhImbueId: mainHand, ohImbueId: offHand, swapMhImbueId: swapMainHand, swapOhImbueId: swapOffHand };

/** The stones, oils and poisons for one weapon, each offered while it fits the weapon. */
export const imbueOptions = (db: Database, field: ImbueField): Array<ConsumableStatOption> =>
	consumableOptions(db, ConsumableType.ConsumableTypeImbue, (imbue, player) => handTakesImbue(imbue, WEAPONS[field](player)));

/** Puts a rogue's poisons, the imbues of one class alone, before the stones. */
export const poisonsFirst = ({ classAllowlist }: Consumable): number => (classAllowlist.length ? 1 : 0);

// Specs that doesn't use Windfury and should always show imbues.
const specsWithoutWindfury = [Spec.SpecFeralBearDruid, Spec.SpecFeralCatDruid];

export const offersMHImbue = (player: Player<any>) =>
	specsWithoutWindfury.includes(player.getSpec()) ||
	!player.getParty() ||
	player.getParty()!.getBuffs().windfuryTotem == TristateEffect.TristateEffectMissing;

// The picker hides for a weapon with an imbue of the shaman. A stone or an oil picked before stays in view, marked as
// overwritten.
export const roomForImbue = (player: Player<any>, field: ImbueField): boolean => !shamanImbue(player, field) || !!player.getConsumes()[field];

export const overwrittenImbue = (field: ImbueField) => (player: Player<any>, value: number) =>
	value && shamanImbue(player, field) ? { tooltip: i18n.t('settings_tab.consumables.imbue.overwritten_tooltip'), partly: false } : undefined;

///////////////////////////////////////////////////////////////////////////
//                               	DRUMS
///////////////////////////////////////////////////////////////////////////

export const DRUMS_CONFIG: Array<ConsumableStatOption> = [
	{ actionId: ActionId.fromItemId(185848), value: Drums.GreaterDrumsOfBattle, stats: [] },
	{ actionId: ActionId.fromItemId(29529), value: Drums.LesserDrumsOfBattle, stats: [] },
	{ actionId: ActionId.fromItemId(185850), value: Drums.GreaterDrumsOfRestoration, stats: [Stat.StatMana] },
	{ actionId: ActionId.fromItemId(29531), value: Drums.LesserDrumsOfRestoration, stats: [Stat.StatMana] },
	{ actionId: ActionId.fromItemId(185852), value: Drums.GreaterDrumsOfWar, stats: [Stat.StatAttackPower, Stat.StatSpellDamage] },
	{ actionId: ActionId.fromItemId(29528), value: Drums.LesserDrumsOfWar, stats: [Stat.StatAttackPower, Stat.StatSpellDamage] },
];

///////////////////////////////////////////////////////////////////////////
//                                   PET
///////////////////////////////////////////////////////////////////////////

export const PetScrollAgi = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(27498),
	fieldName: 'petScrollAgi',
	showWhen: (player: Player<any>) => [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest].includes(player.getSpec()),
});

export const PetScrollStr = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(27503),
	fieldName: 'petScrollStr',
	showWhen: (player: Player<any>) => [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest].includes(player.getSpec()),
});

/** The pet's scrolls, with the item each names, whose stats the picker reads. */
export const petScrollToggles = (db: Database): Array<ConsumeToggle> =>
	[PetScrollAgi, PetScrollStr].flatMap(toggle => {
		const consumable = db.getConsumable(toggle.actionId.itemId);
		return consumable ? [{ ...toggle, consumable }] : [];
	});
