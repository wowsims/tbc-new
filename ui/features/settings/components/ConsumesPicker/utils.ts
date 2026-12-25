import type { TypedIconEnumPickerConfig } from '@features/inputs/input_helpers';
import {
	CONJURED_OPTIONS,
	type ConsumableInputOptions,
	type ConsumableStatOption,
	databaseRelevance,
	DRUMS_CONFIG,
	EXPLOSIVE_CONFIG,
	IMBUE_CONFIG_MH,
	IMBUE_CONFIG_OH,
	listedRelevance,
	makeConsumableInput,
	offersMHImbue,
	overwrittenImbue,
	roomForImbue,
	SWAP_IMBUE_CONFIG_MH,
	SWAP_IMBUE_CONFIG_OH,
} from '@features/settings/model/consumables';
import { Class, ConsumableType, PotionClass, Profession, Spec } from '@generated/proto/common';
import type { Consumable } from '@generated/proto/db';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import type { Database } from '@sim/proto/database';

export type ConsumeConfig = TypedIconEnumPickerConfig<Player<any>, number>;

export interface ConsumeConfigs {
	offensivePotion: ConsumeConfig;
	defensivePotion: ConsumeConfig;
	resourcePotion: ConsumeConfig;
	conjured: ConsumeConfig;
	flask: ConsumeConfig;
	battleElixir: ConsumeConfig;
	guardianElixir: ConsumeConfig;
	food: ConsumeConfig;
	explosive: ConsumeConfig;
	mhImbue: ConsumeConfig;
	ohImbue: ConsumeConfig;
	// The swap weapons' picks, offered while item swap is on.
	swapMhImbue: ConsumeConfig;
	swapOhImbue: ConsumeConfig;
	drums: ConsumeConfig;
	petFood: ConsumeConfig;
}

const PET_SPECS = [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest];
const MIGHTY_RAGE_POTION = 13442;

export const consumeConfigs = (player: Player<any>, db: Database): ConsumeConfigs => {
	const drinksRagePotions = player.getClass() === Class.ClassWarrior || player.getSpec() === Spec.SpecFeralBearDruid;

	const byType = (type: ConsumableType, options: ConsumableInputOptions, includes: (consumable: Consumable) => boolean = () => true) =>
		makeConsumableInput(
			db
				.getConsumablesByType(type)
				.filter(includes)
				.filter(({ id }) => id !== MIGHTY_RAGE_POTION || drinksRagePotions)
				.map(({ id }) => ({ value: id, actionId: ActionId.fromItemId(id) })),
			databaseRelevance(db, type),
			options,
		);
	const listed = (table: ReadonlyArray<ConsumableStatOption>, options: ConsumableInputOptions) =>
		makeConsumableInput(table, listedRelevance(table, player), options);

	const potion = (potionClass: PotionClass, consumesFieldName: 'offensivePotId' | 'defensivePotId' | 'resourcePotId', tooltip: string) =>
		byType(ConsumableType.ConsumableTypePotion, { consumesFieldName, tooltip }, ({ potionClasses }) => potionClasses.includes(potionClass));

	return {
		offensivePotion: potion(PotionClass.PotionClassOffensive, 'offensivePotId', i18n.t('settings_tab.consumables.potions.offensive')),
		defensivePotion: potion(PotionClass.PotionClassDefensive, 'defensivePotId', i18n.t('settings_tab.consumables.potions.defensive')),
		resourcePotion: potion(PotionClass.PotionClassResource, 'resourcePotId', i18n.t('settings_tab.consumables.potions.resource')),
		conjured: listed(CONJURED_OPTIONS, { consumesFieldName: 'conjuredId' }),
		flask: byType(ConsumableType.ConsumableTypeFlask, { consumesFieldName: 'flaskId' }),
		battleElixir: byType(ConsumableType.ConsumableTypeBattleElixir, { consumesFieldName: 'battleElixirId' }),
		guardianElixir: byType(ConsumableType.ConsumableTypeGuardianElixir, { consumesFieldName: 'guardianElixirId' }),
		food: byType(ConsumableType.ConsumableTypeFood, { consumesFieldName: 'foodId' }),
		explosive: listed(EXPLOSIVE_CONFIG, { consumesFieldName: 'explosiveId', tooltip: i18n.t('settings_tab.consumables.engineering.explosives') }),
		mhImbue: listed(IMBUE_CONFIG_MH, {
			consumesFieldName: 'mhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.mhImbue'),
			showWhen: p => offersMHImbue(p) && roomForImbue(p, 'mhImbueId'),
			overwritten: overwrittenImbue('mhImbueId'),
		}),
		ohImbue: listed(IMBUE_CONFIG_OH, {
			consumesFieldName: 'ohImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.ohImbue'),
			showWhen: p => roomForImbue(p, 'ohImbueId'),
			overwritten: overwrittenImbue('ohImbueId'),
		}),
		swapMhImbue: listed(SWAP_IMBUE_CONFIG_MH, {
			consumesFieldName: 'swapMhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.swapMhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && offersMHImbue(p) && roomForImbue(p, 'swapMhImbueId'),
			overwritten: overwrittenImbue('swapMhImbueId'),
		}),
		swapOhImbue: listed(SWAP_IMBUE_CONFIG_OH, {
			consumesFieldName: 'swapOhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.swapOhImbue'),
			showWhen: p => p.itemSwapSettings.getEnableItemSwap() && roomForImbue(p, 'swapOhImbueId'),
			overwritten: overwrittenImbue('swapOhImbueId'),
		}),
		drums: listed(DRUMS_CONFIG, { consumesFieldName: 'drumsId', showWhen: p => p.hasProfession(Profession.Leatherworking) }),
		petFood: byType(ConsumableType.ConsumableTypePetFood, { consumesFieldName: 'petFoodId', showWhen: p => PET_SPECS.includes(p.getSpec()) }),
	};
};
