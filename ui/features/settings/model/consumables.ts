import { makeBooleanConsumeInput } from '@features/inputs/icon_inputs';
import * as InputHelpers from '@features/inputs/input_helpers';
import type { StatFilterScope } from '@features/stat-filters/model/stat_filters';
import { Class, ConsumableType, ConsumesSpec, Drums, ItemSlot, Profession, Race, Spec, Stat, TristateEffect, WeaponType } from '@generated/proto/common';
import type { UIItem as Item } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { StoreField } from '@sim/hooks/useStoreField';
import { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import type { Database } from '@sim/proto/database';
import { isBluntWeaponType, isSharpWeaponType } from '@sim/proto/items';
import { UnitStat } from '@sim/proto/stats';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { CONJURED_CONFIG, type ConsumableOption, relevantConsumableOptions } from '@sim/settings/conjured';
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

const SCROLL_STATS = [Stat.StatAgility, Stat.StatStrength, Stat.StatIntellect, Stat.StatSpirit, Stat.StatArmor];

const FILTERED_TYPES = [
	ConsumableType.ConsumableTypePotion,
	ConsumableType.ConsumableTypeFlask,
	ConsumableType.ConsumableTypeBattleElixir,
	ConsumableType.ConsumableTypeGuardianElixir,
	ConsumableType.ConsumableTypeFood,
	ConsumableType.ConsumableTypePetFood,
];

// The stats the spec weighs consumables by.
const ownStats = (player: Player<any>): Array<Stat> => {
	const { consumableStats, epStats } = player.getSpecConfig();
	return [...(consumableStats ?? []), ...epStats];
};

// The universe adds every stat a consumable grants to the spec's own. An own stat no consumable grants stays in it, so
// the defaults show in full.
export const consumableFilterScope = (player: Player<any>, db: Database): StatFilterScope => {
	const own = new Set(ownStats(player));
	const pool = new Set<number>([...own, ...SCROLL_STATS, ...HAND_TABLES.flatMap(table => table.flatMap(option => option.stats))]);
	for (const { stats } of FILTERED_TYPES.flatMap(type => db.getConsumablesByType(type))) {
		stats.forEach((amount, stat) => amount > 0 && pool.add(stat));
	}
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

// A consumable from the database is relevant by the stats the filter shows, or by the spec's own while it is unset.
export const databaseRelevance = (db: Database, type: ConsumableType): Relevance => {
	const relevantIds = memoLast<ReadonlySet<number>>();
	return (value, player) => {
		const shown = filterStats(player);
		return relevantIds([shown], () => new Set(db.getConsumablesByTypeAndStats(type, [...(shown ?? ownStats(player))]).map(({ id }) => id))).has(value);
	};
};

// A listed option also follows the stats the spec only displays. The filter's defaults leave those out, so an option
// the spec lists for one of them alone stays whatever the filter shows.
export const listedRelevance = (options: ReadonlyArray<ConsumableOption>, player: Player<any>): Relevance => {
	const own = ownStats(player);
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

// A toggle for a consumable that grants one stat. While the filter is unset it is offered when the player's EP weights
// count that stat.
const makeStatConsumeInput = (stat: Stat, config: Parameters<typeof makeBooleanConsumeInput>[0]) => {
	const input = makeBooleanConsumeInput(config);
	const relevant = (player: Player<any>) => filterStats(player)?.has(stat) ?? player.getEpWeights().getStat(stat) > 0;
	return {
		...input,
		storeField: CONSUMABLE_PICKER_FIELDS,
		showWhen: (player: Player<any>) => relevant(player) || input.getValue(player),
		keptBy: (player: Player<any>, value: boolean) => value && !relevant(player),
	} satisfies typeof input;
};

///////////////////////////////////////////////////////////////////////////
//                                 CONJURED
///////////////////////////////////////////////////////////////////////////

export const CONJURED_OPTIONS: Array<ConsumableStatOption> = CONJURED_CONFIG.map(option => ({ ...option, actionId: ActionId.fromItemId(option.value) }));

///////////////////////////////////////////////////////////////////////////
//                               ENGINEERING
///////////////////////////////////////////////////////////////////////////

export const EzThroDynamiteTwo = {
	actionId: ActionId.fromItemId(18588),
	value: 18588,
};

export const CrystalCharge = {
	actionId: ActionId.fromItemId(11566),
	value: 15239,
};

export const AdamantiteGrenade = {
	actionId: ActionId.fromItemId(23737),
	value: 30217,
	showWhen: (player: Player<any>) => player.hasProfession(Profession.Engineering),
};

export const FelIronBomb = {
	actionId: ActionId.fromItemId(23736),
	value: 30216,
	showWhen: (player: Player<any>) => player.hasProfession(Profession.Engineering),
};

export const GnomishFlameTurrent = {
	actionId: ActionId.fromItemId(23841),
	value: 30526,
	showWhen: (player: Player<any>) => player.hasProfession(Profession.Engineering),
};

export const EXPLOSIVE_CONFIG: Array<ConsumableStatOption> = [
	{ ...AdamantiteGrenade, stats: [] },
	{ ...FelIronBomb, stats: [] },
	{ ...CrystalCharge, stats: [] },
	{ ...EzThroDynamiteTwo, stats: [] },
	// { ...GnomishFlameTurrent, stats: [] }, Excluding this thing for now because it's weird and I don't like it
];

export const GoblinSapper = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(10646),
	fieldName: 'goblinSapper',
	showWhen: (player: Player<any>) => player.hasProfession(Profession.Engineering),
});

export const SuperSapper = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(23827),
	fieldName: 'superSapper',
	showWhen: (player: Player<any>) => player.hasProfession(Profession.Engineering),
});

///////////////////////////////////////////////////////////////////////////
//                               WEAPON IMBUES
///////////////////////////////////////////////////////////////////////////

// Oils
export const ManaOil = {
	actionId: ActionId.fromItemId(20748),
	value: 25123,
};
export const BrilWizardOil = {
	actionId: ActionId.fromItemId(20749),
	value: 25122,
};
export const SupWizardOil = {
	actionId: ActionId.fromItemId(22522),
	value: 28017,
};
export const BlessedWizardOil = {
	actionId: ActionId.fromItemId(23123),
	value: 28898,
};
// Stones
export const AdamantiteSharpeningStone = {
	actionId: ActionId.fromItemId(23529),
	value: ADAMANTITE_SHARPENING_STONE_ID,
};
export const AdamantiteWeightstone = {
	actionId: ActionId.fromItemId(28421),
	value: ADAMANTITE_WEIGHTSTONE_ID,
};
export const ConsecratedSharpeningStone = {
	actionId: ActionId.fromItemId(23122),
	value: 28891,
};

// Rogue Poisons
export const RogueInstantPoison = {
	actionId: ActionId.fromItemId(21927),
	value: 26891,
};
export const RogueDeadlyPoison = {
	actionId: ActionId.fromItemId(22054),
	value: 27186,
};
export const RogueWoundPoison = {
	actionId: ActionId.fromItemId(22055),
	value: 27188,
};

type WeaponOf = (player: Player<any>) => Item | undefined;

const isMeleeWeaponType = (weaponType: WeaponType) => isSharpWeaponType(weaponType) || isBluntWeaponType(weaponType);

const fits = (weaponOf: WeaponOf, takes: (weaponType: WeaponType) => boolean, playerClass?: Class) => (player: Player<any>) => {
	const weapon = weaponOf(player);
	return !!weapon && takes(weapon.weaponType) && (playerClass === undefined || player.getClass() === playerClass);
};

// The stones, oils and poisons for one weapon, each offered while it fits the weapon.
const weaponImbues = (weaponOf: WeaponOf): Array<ConsumableStatOption> => {
	const onAnyWeapon = fits(weaponOf, isMeleeWeaponType);
	const onRogueWeapon = fits(weaponOf, isMeleeWeaponType, Class.ClassRogue);
	return [
		{ ...ManaOil, stats: [Stat.StatHealingPower], showWhen: onAnyWeapon },
		{ ...BrilWizardOil, stats: [Stat.StatSpellDamage], showWhen: onAnyWeapon },
		{ ...SupWizardOil, stats: [Stat.StatSpellDamage], showWhen: onAnyWeapon },
		{ ...BlessedWizardOil, stats: [Stat.StatSpellDamage], showWhen: onAnyWeapon },
		{ ...AdamantiteSharpeningStone, stats: [Stat.StatAttackPower], showWhen: fits(weaponOf, isSharpWeaponType) },
		{ ...AdamantiteWeightstone, stats: [Stat.StatAttackPower], showWhen: fits(weaponOf, isBluntWeaponType) },
		{ ...ConsecratedSharpeningStone, stats: [Stat.StatAttackPower], showWhen: onAnyWeapon },
		{ ...RogueInstantPoison, stats: [], showWhen: onRogueWeapon },
		{ ...RogueDeadlyPoison, stats: [], showWhen: onRogueWeapon },
		{ ...RogueWoundPoison, stats: [], showWhen: onRogueWeapon },
	];
};

const mainHand: WeaponOf = player => player.getEquippedItem(ItemSlot.ItemSlotMainHand)?.item;
const offHand: WeaponOf = player => player.getEquippedItem(ItemSlot.ItemSlotOffHand)?.item;
const swapMainHand: WeaponOf = player => player.itemSwapSettings.getItem(ItemSlot.ItemSlotMainHand)?.item;
const swapOffHand: WeaponOf = player => player.itemSwapSettings.getItem(ItemSlot.ItemSlotOffHand)?.item;

export const IMBUE_CONFIG_MH = weaponImbues(mainHand);
export const IMBUE_CONFIG_OH = weaponImbues(offHand);
export const SWAP_IMBUE_CONFIG_MH = weaponImbues(swapMainHand);
export const SWAP_IMBUE_CONFIG_OH = weaponImbues(swapOffHand);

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

///////////////////////////////////////////////////////////////////////////
//                                 SCROLLS
///////////////////////////////////////////////////////////////////////////

export const ScrollAgi = makeStatConsumeInput(Stat.StatAgility, {
	actionId: ActionId.fromItemId(27498),
	fieldName: 'scrollAgi',
});

export const ScrollStr = makeStatConsumeInput(Stat.StatStrength, {
	actionId: ActionId.fromItemId(27503),
	fieldName: 'scrollStr',
});

export const ScrollInt = makeStatConsumeInput(Stat.StatIntellect, {
	actionId: ActionId.fromItemId(27499),
	fieldName: 'scrollInt',
});

export const ScrollSpi = makeStatConsumeInput(Stat.StatSpirit, {
	actionId: ActionId.fromItemId(27501),
	fieldName: 'scrollSpi',
});

export const ScrollArm = makeStatConsumeInput(Stat.StatArmor, {
	actionId: ActionId.fromItemId(27500),
	fieldName: 'scrollArm',
});

///////////////////////////////////////////////////////////////////////////
//                            MISCELLANEOUS
///////////////////////////////////////////////////////////////////////////

export const NightmareSeed = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(22797),
	fieldName: 'nightmareSeed',
	showWhen: (player: Player<any>) => player.getPlayerSpec().isTankSpec,
});

export const Bloodthistle = makeBooleanConsumeInput({
	actionId: ActionId.fromItemId(22710),
	fieldName: 'bloodthistle',
	showWhen: (player: Player<any>) => player.getRace() === Race.RaceBloodElf,
});

export const BoglingRoot = makeStatConsumeInput(Stat.StatAttackPower, {
	actionId: ActionId.fromItemId(5206),
	fieldName: 'boglingRoot',
});

const HAND_TABLES = [CONJURED_OPTIONS, EXPLOSIVE_CONFIG, IMBUE_CONFIG_MH, IMBUE_CONFIG_OH, DRUMS_CONFIG];
