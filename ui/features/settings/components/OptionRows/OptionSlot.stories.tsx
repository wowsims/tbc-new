import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyIcon } from '@testing/storybook/fixtures/settings_reforge_bulk';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { useState } from 'react';

import { NONE, OptionGrid, OptionSlot, slotValue } from './OptionRow';

const ELIXIR = storyIcon('inv_potion_127', 'Elixir of Major Agility', 'item', 22831);
const SCROLL = storyIcon('inv_scroll_02', 'Scroll of Strength V', 'item', 27503);
const STONE = storyIcon('inv_stone_sharpeningstone_07', 'Adamantite Sharpening Stone', 'item', 23529);

interface StoryChoiceProps {
	label: string;
	icon: typeof ELIXIR;
	picked?: boolean;
	empty?: string;
	detail?: string;
}

const StoryChoice = ({ label, icon, picked = true, empty = label, detail }: StoryChoiceProps) => {
	const [value, setValue] = useState(picked ? 'picked' : NONE);
	return (
		<ChoiceField<string>
			className="w-full"
			ariaLabel={label}
			value={value}
			onChange={setValue}
			renderValue={slotValue(empty, undefined, () => detail)}
			options={[
				{ value: NONE, label: 'None' },
				{ value: 'picked', label: icon.name, icon },
			]}
		/>
	);
};

const meta = {
	title: 'Features/Settings/OptionSlot',
	component: OptionSlot,
	tags: ['autodocs'],
	args: { icon: ELIXIR, active: true, children: <StoryChoice label="Critical Strike" icon={ELIXIR} /> },
	argTypes: { icon: { control: false }, children: { control: false } },
	render: args => (
		<div className="w-lg max-w-full">
			<OptionGrid>
				<OptionSlot {...args} />
				<OptionSlot icon={SCROLL} active>
					<StoryChoice label="Strength" icon={SCROLL} />
				</OptionSlot>
			</OptionGrid>
		</div>
	),
} satisfies Meta<typeof OptionSlot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Picked: Story = {};

// What the pick gives stands at the end of the box, and is cut off before the name.
export const WithDetail: Story = {
	args: { children: <StoryChoice label="Critical Strike" icon={ELIXIR} detail="+35 Agility, +20 Crit Rating" /> },
	render: args => (
		<div className="w-lg max-w-full">
			<OptionSlot {...args} />
		</div>
	),
};

export const Overwritten: Story = { args: { overwritten: { overwrittenTooltip: 'Strength overwritten by Strength of Earth Totem' } } };

export const Kept: Story = { args: { kept: 'Kept: the stat filters hide it, but it is picked.' } };

// Nothing picked: the list names the slot.
export const Empty: Story = { args: { icon: undefined, active: false, children: <StoryChoice label="Critical Strike" icon={ELIXIR} picked={false} /> } };

// Nothing picked, and another pick already gives the stat.
export const Covered: Story = {
	args: {
		icon: undefined,
		active: false,
		children: <StoryChoice label="Agility" icon={ELIXIR} picked={false} detail="covered by Elixir of Major Agility" />,
	},
	render: args => (
		<div className="w-lg max-w-full">
			<OptionSlot {...args} />
		</div>
	),
};

/** The two hands of an item swap, whose picks do not say which hand they are for. */
export const Labelled: Story = {
	render: () => (
		<div className="w-lg max-w-full">
			<OptionGrid>
				<OptionSlot label="Main hand: Stones & Oils" icon={STONE} active>
					<StoryChoice label="Main hand: Stones & Oils" icon={STONE} />
				</OptionSlot>
				<OptionSlot label="Off hand: Stones & Oils" icon={undefined} active={false}>
					<StoryChoice label="Off hand: Stones & Oils" icon={STONE} picked={false} empty="None" />
				</OptionSlot>
			</OptionGrid>
		</div>
	),
};
