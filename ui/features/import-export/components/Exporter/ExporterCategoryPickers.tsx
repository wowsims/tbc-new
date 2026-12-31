import { BATCH_EXPORT_CATEGORY_OPTION, EXPORT_CATEGORY_OPTIONS } from '../../exporters/categories';
import type { ExportCategories } from '../../exporters/types';
import { CategoryPickerGrid } from '../CategoryPickerGrid';

export interface ExporterCategoryPickersProps {
	/** Written in place, so its identity has to hold. */
	categories: ExportCategories;
	/** Offers the Batch category after the others. */
	batch?: boolean;
	/** Rung after a write, because the record is not a store and nothing else says it moved. */
	onChange: () => void;
}

export const ExporterCategoryPickers = ({ categories, batch = false, onChange }: ExporterCategoryPickersProps) => (
	<CategoryPickerGrid
		options={batch ? [...EXPORT_CATEGORY_OPTIONS, BATCH_EXPORT_CATEGORY_OPTION] : EXPORT_CATEGORY_OPTIONS}
		idPrefix="link-exporter-"
		isTicked={category => categories[category]}
		onChange={(category, next) => {
			categories[category] = next;
			onChange();
		}}
	/>
);
