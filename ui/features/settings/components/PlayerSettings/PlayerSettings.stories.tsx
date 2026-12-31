import type { Meta, StoryObj } from '@storybook/react-vite';
import { StoryBoolean, StoryEnum, storyIcon } from '@testing/storybook/fixtures/settings_reforge_bulk';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { useState } from 'react';

import { NONE, OptionGrid, OptionSlot, slotValue } from '../OptionRows/OptionRow';
import { PlayerSettingsView } from './PlayerSettings';

const RACES = [
	{ name: 'Human', value: 1 },
	{ name: 'Dwarf', value: 3 },
	{ name: 'Orc', value: 2 },
];

const PROFESSIONS = [
	{ name: 'None', value: 0 },
	{ name: 'Blacksmithing', value: 2 },
	{ name: 'Engineering', value: 4 },
];

const FACTIONS = [
	{ name: 'The Aldor', value: 0 },
	{ name: 'The Scryers', value: 1 },
];

const QUIVER = storyIcon('inv_misc_quiver_08', 'Quiver of the Night Watch', 'item', 18714);

// A spec's quiver, as the slot the live tab draws for an icon input with several choices.
const StoryQuiver = () => {
	const [value, setValue] = useState('picked');
	return (
		<OptionGrid>
			<OptionSlot icon={value === NONE ? undefined : QUIVER} active={value !== NONE}>
				<ChoiceField<string>
					className="w-full"
					ariaLabel="Quiver"
					value={value}
					onChange={setValue}
					renderValue={slotValue('Quiver')}
					options={[
						{ value: NONE, label: 'None' },
						{ value: 'picked', label: QUIVER.name, icon: QUIVER },
					]}
				/>
			</OptionSlot>
		</OptionGrid>
	);
};

const meta = {
	title: 'Features/Settings/PlayerSettings',
	component: PlayerSettingsView,
	tags: ['autodocs'],
	args: {
		iconInputs: <StoryQuiver />,
		race: <StoryEnum id="story-race" label="Race" values={RACES} />,
		shattFaction: <StoryEnum id="story-shatt-faction" label="Exalted With" values={FACTIONS} />,
		inputs: [<StoryBoolean key="start" id="story-start-in-combat" label="Start in combat" layout="inline" />],
		professions: [
			<StoryEnum key="p1" id="story-profession-1" label="Profession 1" values={PROFESSIONS} initial={2} />,
			<StoryEnum key="p2" id="story-profession-2" label="Profession 2" values={PROFESSIONS} initial={4} />,
		],
	},
	argTypes: {
		iconInputs: { control: false },
		race: { control: false },
		shattFaction: { control: false },
		inputs: { control: false },
		professions: { control: false },
	},
} satisfies Meta<typeof PlayerSettingsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoSpecInputs: Story = { args: { iconInputs: undefined, inputs: [] } };
