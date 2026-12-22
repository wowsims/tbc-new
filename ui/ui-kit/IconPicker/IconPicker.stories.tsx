import type { Meta, StoryObj } from '@storybook/react-vite';
import { KEPT_TOOLTIP } from '@testing/storybook/fixtures/kept';
import { OVERWRITTEN_TOOLTIP, PARTLY_OVERWRITTEN_TOOLTIP } from '@testing/storybook/fixtures/overwritten';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { IconPicker, type IconPickerProps } from './IconPicker';

const ICONS = 'https://wow.zamimg.com/images/wow/icons/large';
const icon = (file: string, name: string, spellId: number): ResolvedIcon => ({
	iconUrl: `${ICONS}/${file}.jpg`,
	name,
	href: `https://www.wowhead.com/tbc/spell=${spellId}`,
});

const KINGS = icon('spell_magic_magearmor', 'Blessing of Kings', 20217);
const MARK = icon('spell_nature_regeneration', 'Mark of the Wild', 26990);
const IMPROVED_MARK = icon('spell_nature_regeneration', 'Improved Mark of the Wild', 17055);
const BATTLE_SHOUT = icon('ability_warrior_battleshout', 'Battle Shout', 2048);
const COMMANDING_PRESENCE = icon('spell_nature_focusedmind', 'Commanding Presence', 12861);
const SAPPHIRE: ResolvedIcon = {
	iconUrl: `${ICONS}/inv_misc_gem_sapphire_01.jpg`,
	name: "Solarian's Sapphire",
	href: 'https://www.wowhead.com/tbc/item=30446',
};
const INNERVATE = icon('spell_nature_lightning', 'Innervate', 29166);

const IconPickerStory = ({ value: initialValue, onChange, ...props }: IconPickerProps) => {
	const [value, setValue] = useState(initialValue);
	return (
		<IconPicker
			{...props}
			value={value}
			onChange={next => {
				setValue(next);
				onChange(next);
			}}
		/>
	);
};

const meta = {
	title: 'Kit/IconPicker',
	component: IconPicker,
	tags: ['autodocs'],
	args: {
		states: 2,
		icon: KINGS,
		value: 0,
		onChange: fn(),
	},
	argTypes: {
		states: { control: 'number' },
		value: { control: false },
		disabled: { control: 'boolean' },
		icon: { control: false },
		improvedIcon: { control: false },
		improvedIcon2: { control: false },
		className: { control: 'text' },
	},
	render: args => <IconPickerStory {...args} />,
} satisfies Meta<typeof IconPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Boolean: Story = {};
export const Tristate: Story = { args: { states: 3, icon: MARK, improvedIcon: IMPROVED_MARK, value: 2 } };
export const Quadstate: Story = {
	args: { states: 4, icon: BATTLE_SHOUT, improvedIcon: COMMANDING_PRESENCE, improvedIcon2: SAPPHIRE, value: 3 },
};
export const Counter: Story = { args: { states: 0, icon: INNERVATE, value: 4 } };
export const Disabled: Story = { args: { disabled: true, value: 1 } };
export const Labelled: Story = { args: { label: 'Blessing of Kings', value: 1 } };
export const Kept: Story = { args: { value: 1, keptTooltip: KEPT_TOOLTIP } };
export const KeptQuadstate: Story = { args: { ...Quadstate.args, keptTooltip: KEPT_TOOLTIP } };
export const Overwritten: Story = { args: { value: 1, overwrittenTooltip: OVERWRITTEN_TOOLTIP } };
/** Unpicked, the badge reads what the toggle would add once picked. */
export const PartlyOverwrittenUnpicked: Story = { args: { value: 0, overwrittenTooltip: PARTLY_OVERWRITTEN_TOOLTIP, overwrittenPartly: true } };
