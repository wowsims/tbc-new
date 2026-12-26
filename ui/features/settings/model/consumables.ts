import { makeBooleanConsumeInput } from '@features/inputs/icon_inputs';
import * as InputHelpers from '@features/inputs/input_helpers';
import type { StatFilterScope } from '@features/stat-filters/model/stat_filters';
import { ConsumableType, ConsumesSpec, Drums, ItemSlot, Spec, Stat, TristateEffect } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import type { UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { StoreField } from '@sim/hooks/useStoreField';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import type { Database } from '@sim/proto/database';
import { UnitStat } from '@sim/proto/stats';
import {
	consumableAllowed,
	type ConsumableOption,
	consumableStats,
	explosiveUsedBeside,
	grantsAnyOf,
	handTakesImbue,
	ownConsumableStats,
	relevantConsumableOptions,
} from '@sim/settings/consumables';
import { orderedExtraIds } from '@sim/settings/migrate_consumes';
import { type ImbueField, shamanImbue } from '@sim/settings/shaman_imbue';
import { memoLast } from '@sim/utils/misc';

export interface ConsumableStatOption extends ConsumableOption {
	actionId: ActionId;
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
}

const consumableColumns = (offered: number): number => (offered > 10 ? 3 : offered > 5 ? 2 : 1);

// The class, race, gear and professions decide whether a consumable is offered at all. The stats only trim what is
// offered: a consumable already picked stays offered with its stats hidden, marked as kept.
export const makeConsumableInput = (
	consumables: ReadonlyArray<Pick<ConsumableStatOption, 'value' | 'actionId' | 'showWhen'>>,
	relevant: Relevance,
	{ consumesFieldName, tooltip, showWhen, overwritten }: ConsumableInputOptions,
): InputHelpers.TypedIconEnumPickerConfig<Player<any>, number> => {
	const listed = new Set(consumables.map(({ value }) => value));
	const getValue = (player: Player<any>) => player.getConsumes()[consumesFieldName] as number;
	const values = consumables.map(({ value, actionId, showWhen: available }) => ({
		value,
		actionId,
		showWhen: (player: Player<any>) => (!available || available(player)) && (relevant(value, player) || getValue(player) === value),
	}));
	return {
		type: 'iconEnum',
		tooltip,
		numColumns: player => consumableColumns(values.filter(value => value.showWhen(player)).length),
		values: [{ value: 0, iconUrl: '', tooltip: i18n.t('common.none') }, ...values],
		equals: (a, b) => a === b,
		zeroValue: 0,
		storeField: CONSUMABLE_PICKER_FIELDS,
		showWhen: player => (!showWhen || showWhen(player)) && values.some(value => value.showWhen(player)),
		// A saved id that is not in the list stays set, with nothing to mark.
		keptBy: (player, value) => listed.has(value) && !relevant(value, player),
		overwritten,
		getValue,
		setValue: (player, newValue) => {
			const newConsumes = { ...player.getConsumes(), [consumesFieldName]: newValue };
			if (consumesFieldName === 'flaskId' && newValue !== 0) {
				newConsumes.guardianElixirId = 0;
				newConsumes.battleElixirId = 0;
			}
			if ((consumesFieldName === 'battleElixirId' || consumesFieldName === 'guardianElixirId') && newValue !== 0) {
				newConsumes.flaskId = 0;
			}
			player.setConsumes(newConsumes);
		},
	};
};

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
		showWhen: player => consumableAllowed(consumable, player) && offered(consumable, player),
	}));

/** The relevance of the options that go by the stats the spec displays or includes too. */
export const optionRelevance = (db: Database, options: ReadonlyArray<ConsumableOption>, player: Player<any>): Relevance =>
	atLevel(db, listedRelevance(options, player));

export type ConsumeToggle = InputHelpers.TypedIconPickerConfig<Player<any>, boolean> & { consumable: Consumable };

// A consumable picked any number at a time into the spec's extra ids, one of each exclusive group.
const makeExtraToggle = (db: Database, consumable: Consumable, relevant: Relevance): ConsumeToggle => {
	const picked = (player: Player<any>) => player.getConsumes().extraIds.includes(consumable.id);
	const replaces = (id: number) => id === consumable.id || (!!consumable.groupKey && db.getConsumable(id)?.groupKey === consumable.groupKey);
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
			const others = consumes.extraIds.filter(id => !(newValue ? replaces(id) : id === consumable.id));
			player.setConsumes({ ...consumes, extraIds: newValue ? orderedExtraIds([...others, consumable.id]) : others });
		},
	};
};

// One that grants a stat. While the filter is unset it is offered when the player's EP weights count that stat.
const statToggle = (db: Database, consumable: Consumable): ConsumeToggle => {
	const stats = consumableStats(consumable, db);
	return makeExtraToggle(
		db,
		consumable,
		atLevel(db, (_, player) => {
			const shown = filterStats(player);
			return !stats.length || stats.some(stat => shown?.has(stat) ?? player.getEpWeights().getStat(stat) > 0);
		}),
	);
};

const TOGGLED_TYPES = [
	ConsumableType.ConsumableTypeOther,
	ConsumableType.ConsumableTypeUnknown,
	ConsumableType.ConsumableTypeHerb,
	ConsumableType.ConsumableTypeBandage,
	ConsumableType.ConsumableTypeDevice,
];

export const scrollToggles = (db: Database) => db.getConsumablesByType(ConsumableType.ConsumableTypeScroll).map(scroll => statToggle(db, scroll));
/** Everything with no picker of its own. */
export const otherToggles = (db: Database) => TOGGLED_TYPES.flatMap(type => db.getConsumablesByType(type)).map(consumable => statToggle(db, consumable));
/** The sappers, used beside the picked explosive. */
export const sapperToggles = (db: Database) =>
	db
		.getConsumablesByType(ConsumableType.ConsumableTypeExplosive)
		.filter(explosiveUsedBeside)
		.map(sapper =>
			makeExtraToggle(
				db,
				sapper,
				atLevel(db, () => true),
			),
		);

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
