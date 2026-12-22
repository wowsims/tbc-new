import { BooleanPicker } from '@ui-kit/BooleanPicker';
import type { BooleanPickerConfig } from '@ui-kit/BooleanPicker/types';
import { useMemo } from 'react';

import { BATCH_EXPORT_CATEGORY_OPTION, EXPORT_CATEGORY_OPTIONS } from '../../exporters/categories';
import type { ExportCategories } from '../../exporters/types';

export interface ExporterCategoryPickersProps {
	/** Written in place — the record is the pickers' modObject, and its identity has to hold. */
	categories: ExportCategories;
	/** Offers the Batch category after the others. */
	batch?: boolean;
	/** Rung after a write, because the record is not a store and nothing else says it moved. */
	onChange: () => void;
}

export const ExporterCategoryPickers = ({ categories, batch = false, onChange }: ExporterCategoryPickersProps) => {
	const configs = useMemo(
		() =>
			(batch ? [...EXPORT_CATEGORY_OPTIONS, BATCH_EXPORT_CATEGORY_OPTION] : EXPORT_CATEGORY_OPTIONS).map(
				(option): BooleanPickerConfig<ExportCategories> => ({
					id: `link-exporter-${option.category}`,
					label: option.label,
					labelTooltip: option.labelTooltip,
					layout: 'inline',
					getValue: current => current[option.category],
					setValue: (current, newValue) => {
						current[option.category] = newValue;
						onChange();
					},
				}),
			),
		[batch, onChange],
	);

	return (
		<div className="grid grid-cols-4 gap-x-5 gap-y-1 max-md:grid-cols-3">
			{configs.map(config => (
				<BooleanPicker key={config.id} modObject={categories} config={config} />
			))}
		</div>
	);
};
