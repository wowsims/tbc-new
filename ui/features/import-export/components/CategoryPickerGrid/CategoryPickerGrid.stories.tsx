import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { EXPORT_CATEGORY_OPTIONS } from '../../exporters/categories';
import { CategoryPickerGrid, type CategoryPickerGridProps } from './CategoryPickerGrid';

const StatefulGrid = ({ isTicked, onChange, ...props }: CategoryPickerGridProps) => {
	const [ticked, setTicked] = useState(() => new Set(props.options.map(option => option.category).filter(isTicked)));
	return (
		<CategoryPickerGrid
			{...props}
			isTicked={category => ticked.has(category)}
			onChange={(category, on) => {
				const next = new Set(ticked);
				if (on) next.add(category);
				else next.delete(category);
				setTicked(next);
				onChange(category, on);
			}}
		/>
	);
};

const meta = {
	title: 'Features/ImportExport/Components/CategoryPickerGrid',
	component: CategoryPickerGrid,
	tags: ['autodocs'],
	args: { options: EXPORT_CATEGORY_OPTIONS, isTicked: (_category: SimSettingCategories): boolean => true, onChange: fn(), idPrefix: 'category-picker-' },
	argTypes: { options: { control: false } },
	render: args => <StatefulGrid {...args} />,
} satisfies Meta<typeof CategoryPickerGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllTicked: Story = {};

export const Small: Story = {
	args: {
		options: EXPORT_CATEGORY_OPTIONS.filter(option => option.category !== SimSettingCategories.Encounter),
		isTicked: category => category !== SimSettingCategories.Gear,
		size: 'xs',
	},
};
