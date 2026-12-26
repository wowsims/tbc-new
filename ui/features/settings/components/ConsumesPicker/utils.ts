import type { TypedIconEnumPickerConfig } from '@features/inputs/input_helpers';
import {
	type ConsumableInputOptions,
	consumableOptions as optionsOfType,
	type ConsumableStatOption,
	type ConsumeToggle,
	databaseRelevance,
	DRUMS_CONFIG,
	foodRelevance,
	imbueOptions,
	listedRelevance,
	makeConsumableInput,
	offersMHImbue,
	optionRelevance,
	otherToggles,
	overwrittenImbue,
	petScrollToggles,
	poisonsFirst,
	roomForImbue,
	sapperToggles,
	scrollInputs,
} from '@features/settings/model/consumables';
import { ConsumableType, PotionClass, Profession, Spec } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import type { Database } from '@sim/proto/database';
import { explosiveUsedBeside, fillsPowerBar } from '@sim/settings/consumables';
import type { ImbueField } from '@sim/settings/shaman_imbue';

export type ConsumeConfig = TypedIconEnumPickerConfig<Player<any>, number>;

export interface ConsumeConfigs {
	// One pick per potion class, each offering the potions of that class.
	offensivePotion: ConsumeConfig;
	defensivePotion: ConsumeConfig;
	resourcePotion: ConsumeConfig;
	conjured: ConsumeConfig;
	flask: ConsumeConfig;
	battleElixir: ConsumeConfig;
	guardianElixir: ConsumeConfig;
	// One pick per stat, each offering the scrolls of that stat.
	scrolls: Array<ConsumeConfig>;
	food: ConsumeConfig;
	explosive: ConsumeConfig;
	// The sappers, picked beside the explosive.
	explosiveExtras: Array<ConsumeToggle>;
	mhImbue: ConsumeConfig;
	ohImbue: ConsumeConfig;
	// The swap weapons' picks, offered while item swap is on.
	swapMhImbue: ConsumeConfig;
	swapOhImbue: ConsumeConfig;
	drums: ConsumeConfig;
	petFood: ConsumeConfig;
	petScrolls: Array<ConsumeToggle>;
	// Everything with no picker of its own.
	miscellaneous: Array<ConsumeToggle>;
}

const PET_SPECS = [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest];

export const consumeConfigs = (player: Player<any>, db: Database): ConsumeConfigs => {
	const byStats = databaseRelevance(db);
	const byType = (type: ConsumableType, options: ConsumableInputOptions, relevant = byStats) =>
		makeConsumableInput(optionsOfType(db, type), relevant, options);
	// A rejuvenation potion heals too, which is all it does for a class without mana.
	const inClass = (potionClass: PotionClass) => (potion: Consumable, player: Player<any>) =>
		potion.potionClasses.includes(potionClass) && (potionClass !== PotionClass.PotionClassResource || fillsPowerBar(potion, player, db));
	const potion = (potionClass: PotionClass, options: ConsumableInputOptions) =>
		makeConsumableInput(optionsOfType(db, ConsumableType.ConsumableTypePotion, inClass(potionClass)), byStats, options);
	const listed = (options: ReadonlyArray<ConsumableStatOption>, input: ConsumableInputOptions) =>
		makeConsumableInput(options, optionRelevance(db, options, player), input);

	const imbue = (field: ImbueField, input: Pick<ConsumableInputOptions, 'tooltip' | 'showWhen'>) =>
		listed(imbueOptions(db, field), { ...input, consumesFieldName: field, overwritten: overwrittenImbue(field), rankOf: poisonsFirst });

	// In the picker's order, which the Consumables card takes for its icons (`consumableOptions`).
	return {
		offensivePotion: potion(PotionClass.PotionClassOffensive, {
			consumesFieldName: 'offensivePotId',
			tooltip: i18n.t('settings_tab.consumables.potions.offensive'),
		}),
		defensivePotion: potion(PotionClass.PotionClassDefensive, {
			consumesFieldName: 'defensivePotId',
			tooltip: i18n.t('settings_tab.consumables.potions.defensive'),
		}),
		resourcePotion: potion(PotionClass.PotionClassResource, {
			consumesFieldName: 'resourcePotId',
			tooltip: i18n.t('settings_tab.consumables.potions.resource'),
		}),
		conjured: listed(optionsOfType(db, ConsumableType.ConsumableTypeConjured), { consumesFieldName: 'conjuredId' }),
		flask: byType(ConsumableType.ConsumableTypeFlask, { consumesFieldName: 'flaskId' }),
		battleElixir: byType(ConsumableType.ConsumableTypeBattleElixir, { consumesFieldName: 'battleElixirId' }),
		guardianElixir: byType(ConsumableType.ConsumableTypeGuardianElixir, { consumesFieldName: 'guardianElixirId' }),
		scrolls: scrollInputs(db),
		food: byType(ConsumableType.ConsumableTypeFood, { consumesFieldName: 'foodId' }, foodRelevance(db)),
		explosive: listed(
			optionsOfType(db, ConsumableType.ConsumableTypeExplosive, explosive => !explosiveUsedBeside(explosive)),
			{ consumesFieldName: 'explosiveId', tooltip: i18n.t('settings_tab.consumables.engineering.explosives') },
		),
		explosiveExtras: sapperToggles(db),
		mhImbue: imbue('mhImbueId', {
			tooltip: i18n.t('settings_tab.consumables.imbue.mhImbue'),
			showWhen: p => offersMHImbue(p) && roomForImbue(p, 'mhImbueId'),
		}),
		ohImbue: imbue('ohImbueId', {
			tooltip: i18n.t('settings_tab.consumables.imbue.ohImbue'),
			showWhen: p => roomForImbue(p, 'ohImbueId'),
		}),
		swapMhImbue: imbue('swapMhImbueId', {
			tooltip: i18n.t('settings_tab.consumables.imbue.swapMhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && offersMHImbue(p) && roomForImbue(p, 'swapMhImbueId'),
		}),
		swapOhImbue: imbue('swapOhImbueId', {
			tooltip: i18n.t('settings_tab.consumables.imbue.swapOhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && roomForImbue(p, 'swapOhImbueId'),
		}),
		drums: makeConsumableInput(DRUMS_CONFIG, listedRelevance(DRUMS_CONFIG, player), {
			consumesFieldName: 'drumsId',
			showWhen: p => p.hasProfession(Profession.Leatherworking),
		}),
		petFood: byType(ConsumableType.ConsumableTypePetFood, { consumesFieldName: 'petFoodId', showWhen: p => PET_SPECS.includes(p.getSpec()) }),
		petScrolls: petScrollToggles(db),
		miscellaneous: otherToggles(db),
	};
};

// Picked under item swap, on the Character card.
const SWAP_PICKS: ReadonlyArray<keyof ConsumeConfigs> = ['swapMhImbue', 'swapOhImbue'];
// Those that only matter in a fight, which a gear planner lists none of.
const FIGHT_PICKS: ReadonlyArray<keyof ConsumeConfigs> = [
	'offensivePotion',
	'defensivePotion',
	'resourcePotion',
	'conjured',
	'explosive',
	'explosiveExtras',
	'drums',
	'petFood',
	'petScrolls',
	'miscellaneous',
];

/** What `ConsumesPicker` lists, in its order. */
export const consumableOptions = (configs: ConsumeConfigs, gearPlanner: boolean): Array<ConsumeConfig | ConsumeToggle> =>
	(Object.keys(configs) as Array<keyof ConsumeConfigs>)
		.filter(key => !SWAP_PICKS.includes(key) && !(gearPlanner && FIGHT_PICKS.includes(key)))
		.flatMap((key): ConsumeConfig | ConsumeToggle | Array<ConsumeConfig | ConsumeToggle> => configs[key]);
