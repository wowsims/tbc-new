import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { LINK_DEFAULT_CATEGORIES } from '@sim/state/sim_links';
import { getEnumValues } from '@sim/utils/collections';

import type { ExportCategories } from './types';

type CategoryOption = { category: SimSettingCategories; label: string; labelTooltip: string };

// Offered by the JSON and SIML exports alone: a link never carries the batch.
export const BATCH_EXPORT_CATEGORY_OPTION: CategoryOption = {
	category: SimSettingCategories.Batch,
	label: i18n.t('export.categories.batch.label'),
	labelTooltip: i18n.t('export.categories.batch.tooltip'),
};

export const CATEGORY_OPTIONS: ReadonlyArray<CategoryOption> = [
	{
		category: SimSettingCategories.Gear,
		label: i18n.t('export.categories.gear.label'),
		labelTooltip: i18n.t('export.categories.gear.tooltip'),
	},
	{
		category: SimSettingCategories.Talents,
		label: i18n.t('export.categories.talents.label'),
		labelTooltip: i18n.t('export.categories.talents.tooltip'),
	},
	{
		category: SimSettingCategories.Rotation,
		label: i18n.t('export.categories.rotation.label'),
		labelTooltip: i18n.t('export.categories.rotation.tooltip'),
	},
	{
		category: SimSettingCategories.Consumes,
		label: i18n.t('export.categories.consumes.label'),
		labelTooltip: i18n.t('export.categories.consumes.tooltip'),
	},
	{
		category: SimSettingCategories.External,
		label: i18n.t('export.categories.external.label'),
		labelTooltip: i18n.t('export.categories.external.tooltip'),
	},
	{
		category: SimSettingCategories.Miscellaneous,
		label: i18n.t('export.categories.miscellaneous.label'),
		labelTooltip: i18n.t('export.categories.miscellaneous.tooltip'),
	},
	{
		category: SimSettingCategories.Encounter,
		label: i18n.t('export.categories.encounter.label'),
		labelTooltip: i18n.t('export.categories.encounter.tooltip'),
	},
	{
		category: SimSettingCategories.UISettings,
		label: i18n.t('export.categories.ui_settings.label'),
		labelTooltip: i18n.t('export.categories.ui_settings.tooltip'),
	},
	BATCH_EXPORT_CATEGORY_OPTION,
];

// The exporter never offers the UI settings, though a hand-written link can hold them.
export const EXPORT_CATEGORY_OPTIONS: ReadonlyArray<CategoryOption> = CATEGORY_OPTIONS.filter(
	option => option.category !== SimSettingCategories.UISettings && option.category !== SimSettingCategories.Batch,
);

export const defaultExportCategories = (ticked = LINK_DEFAULT_CATEGORIES): ExportCategories =>
	Object.fromEntries(
		(getEnumValues(SimSettingCategories) as Array<SimSettingCategories>).map(category => [category, ticked.includes(category)]),
	) as ExportCategories;

export const selectedCategories = (categories: ExportCategories): Array<SimSettingCategories> =>
	(getEnumValues(SimSettingCategories) as Array<SimSettingCategories>).filter(category => categories[category]);
