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
	offersOHImbue,
} from '@features/settings/model/consumables';
import { Class, ConsumableType, Profession, Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import type { Database } from '@sim/proto/database';

export type ConsumeConfig = TypedIconEnumPickerConfig<Player<any>, number>;

export interface ConsumeConfigs {
	potion: ConsumeConfig;
	conjured: ConsumeConfig;
	flask: ConsumeConfig;
	battleElixir: ConsumeConfig;
	guardianElixir: ConsumeConfig;
	food: ConsumeConfig;
	explosive: ConsumeConfig;
	mhImbue: ConsumeConfig;
	ohImbue: ConsumeConfig;
	drums: ConsumeConfig;
	petFood: ConsumeConfig;
}

const PET_SPECS = [Spec.SpecHunter, Spec.SpecWarlock, Spec.SpecDpsPriest];
const MIGHTY_RAGE_POTION = 13442;

export const consumeConfigs = (player: Player<any>, db: Database): ConsumeConfigs => {
	const drinksRagePotions = player.getClass() === Class.ClassWarrior || player.getSpec() === Spec.SpecFeralBearDruid;

	const byType = (type: ConsumableType, options: ConsumableInputOptions) =>
		makeConsumableInput(
			db
				.getConsumablesByType(type)
				.filter(({ id }) => id !== MIGHTY_RAGE_POTION || drinksRagePotions)
				.map(({ id }) => ({ value: id, actionId: ActionId.fromItemId(id) })),
			databaseRelevance(db, type),
			options,
		);
	const listed = (table: ReadonlyArray<ConsumableStatOption>, options: ConsumableInputOptions) =>
		makeConsumableInput(table, listedRelevance(table, player), options);

	return {
		potion: byType(ConsumableType.ConsumableTypePotion, { consumesFieldName: 'potId', tooltip: i18n.t('settings_tab.consumables.potions.combat') }),
		conjured: listed(CONJURED_OPTIONS, { consumesFieldName: 'conjuredId' }),
		flask: byType(ConsumableType.ConsumableTypeFlask, { consumesFieldName: 'flaskId' }),
		battleElixir: byType(ConsumableType.ConsumableTypeBattleElixir, { consumesFieldName: 'battleElixirId' }),
		guardianElixir: byType(ConsumableType.ConsumableTypeGuardianElixir, { consumesFieldName: 'guardianElixirId' }),
		food: byType(ConsumableType.ConsumableTypeFood, { consumesFieldName: 'foodId' }),
		explosive: listed(EXPLOSIVE_CONFIG, { consumesFieldName: 'explosiveId', tooltip: i18n.t('settings_tab.consumables.engineering.explosives') }),
		mhImbue: listed(IMBUE_CONFIG_MH, {
			consumesFieldName: 'mhImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.mhImbue'),
			showWhen: offersMHImbue,
		}),
		ohImbue: listed(IMBUE_CONFIG_OH, {
			consumesFieldName: 'ohImbueId',
			tooltip: i18n.t('settings_tab.consumables.imbue.ohImbue'),
			showWhen: offersOHImbue,
		}),
		drums: listed(DRUMS_CONFIG, { consumesFieldName: 'drumsId', showWhen: p => p.hasProfession(Profession.Leatherworking) }),
		petFood: byType(ConsumableType.ConsumableTypePetFood, { consumesFieldName: 'petFoodId', showWhen: p => PET_SPECS.includes(p.getSpec()) }),
	};
};
