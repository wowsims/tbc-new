import type { SimSettingCategories } from '@sim/constants/sim_settings';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import type { ControlSize } from '@ui-kit/Field';

export interface CategoryPickerOption {
	category: SimSettingCategories;
	label: string;
	labelTooltip: string;
}

export interface CategoryPickerGridProps {
	options: ReadonlyArray<CategoryPickerOption>;
	isTicked: (category: SimSettingCategories) => boolean;
	onChange: (category: SimSettingCategories, on: boolean) => void;
	/** Each checkbox's id is this prefix and its category. */
	idPrefix: string;
	size?: ControlSize;
}

/** One checkbox for each settings category, in a grid. */
export const CategoryPickerGrid = ({ options, isTicked, onChange, idPrefix, size }: CategoryPickerGridProps) => (
	<div className="grid grid-cols-4 gap-x-4 gap-y-1 max-md:grid-cols-3">
		{options.map(option => (
			<BooleanPicker
				key={option.category}
				id={`${idPrefix}${option.category}`}
				label={option.label}
				labelTooltip={option.labelTooltip}
				layout="inline"
				size={size}
				value={isTicked(option.category)}
				onChange={on => onChange(option.category, on)}
			/>
		))}
	</div>
);
