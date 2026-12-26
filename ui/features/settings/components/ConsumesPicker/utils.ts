import type { TypedIconEnumPickerConfig } from '@features/inputs/input_helpers';
import {
	type ConsumableInputOptions,
	consumableOptions,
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
	roomForImbue,
	sapperToggles,
	scrollToggles,
} from '@features/settings/model/consumables';
import { ConsumableType, PotionClass, Profession, Spec } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import type { Database } from '@sim/proto/database';
import { explosiveUsedBeside, fillsPowerBar } from '@sim/settings/consumables';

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
	scrolls: Array<ConsumeToggle>;
	miscellaneous: Array<ConsumeToggle>;
	petFood: ConsumeConfig;
}

const PET_SPECS = [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest];

export const consumeConfigs = (player: Player<any>, db: Database): ConsumeConfigs => {
	const byStats = databaseRelevance(db);
	const byType = (type: ConsumableType, options: ConsumableInputOptions, relevant = byStats) =>
		makeConsumableInput(consumableOptions(db, type), relevant, options);
	// A rejuvenation potion heals too, which is all it does for a class without mana.
	const inClass = (potionClass: PotionClass) => (potion: Consumable, player: Player<any>) =>
		potion.potionClasses.includes(potionClass) && (potionClass !== PotionClass.PotionClassResource || fillsPowerBar(potion, player, db));
	const potion = (potionClass: PotionClass, options: ConsumableInputOptions) =>
		makeConsumableInput(consumableOptions(db, ConsumableType.ConsumableTypePotion, inClass(potionClass)), byStats, options);
	const listed = (options: ReadonlyArray<ConsumableStatOption>, input: ConsumableInputOptions) =>
		makeConsumableInput(options, optionRelevance(db, options, player), input);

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
		conjured: listed(consumableOptions(db, ConsumableType.ConsumableTypeConjured), { consumesFieldName: 'conjuredId' }),
		flask: byType(ConsumableType.ConsumableTypeFlask, { consumesFieldName: 'flaskId' }),
		battleElixir: byType(ConsumableType.ConsumableTypeBattleElixir, { consumesFieldName: 'battleElixirId' }),
		guardianElixir: byType(ConsumableType.ConsumableTypeGuardianElixir, { consumesFieldName: 'guardianElixirId' }),
		food: byType(ConsumableType.ConsumableTypeFood, { consumesFieldName: 'foodId' }, foodRelevance(db)),
		explosive: listed(
			consumableOptions(db, ConsumableType.ConsumableTypeExplosive, explosive => !explosiveUsedBeside(explosive)),
			{ consumesFieldName: 'explosiveId', tooltip: i18n.t('settings_tab.consumables.engineering.explosives') },
		),
		explosiveExtras: sapperToggles(db),
		mhImbue: listed(imbueOptions(db, 'mhImbueId'), {
			consumesFieldName: 'mhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.mhImbue'),
			showWhen: p => offersMHImbue(p) && roomForImbue(p, 'mhImbueId'),
			overwritten: overwrittenImbue('mhImbueId'),
		}),
		ohImbue: listed(imbueOptions(db, 'ohImbueId'), {
			consumesFieldName: 'ohImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.ohImbue'),
			showWhen: p => roomForImbue(p, 'ohImbueId'),
			overwritten: overwrittenImbue('ohImbueId'),
		}),
		swapMhImbue: listed(imbueOptions(db, 'swapMhImbueId'), {
			consumesFieldName: 'swapMhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.swapMhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && offersMHImbue(p) && roomForImbue(p, 'swapMhImbueId'),
			overwritten: overwrittenImbue('swapMhImbueId'),
		}),
		swapOhImbue: listed(imbueOptions(db, 'swapOhImbueId'), {
			consumesFieldName: 'swapOhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.swapOhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && roomForImbue(p, 'swapOhImbueId'),
			overwritten: overwrittenImbue('swapOhImbueId'),
		}),
		drums: makeConsumableInput(DRUMS_CONFIG, listedRelevance(DRUMS_CONFIG, player), {
			consumesFieldName: 'drumsId',
			showWhen: p => p.hasProfession(Profession.Leatherworking),
		}),
		scrolls: scrollToggles(db),
		miscellaneous: otherToggles(db),
		petFood: byType(ConsumableType.ConsumableTypePetFood, { consumesFieldName: 'petFoodId', showWhen: p => PET_SPECS.includes(p.getSpec()) }),
	};
};
