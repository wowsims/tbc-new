import { Target as TargetProto } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeDynamicBossTarget, makeStoryEncounter } from '@testing/storybook/fixtures/encounter';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { NumberField } from '@ui-kit/TextField';
import { fn } from 'storybook/test';

import { EncounterOptions } from '../EncounterOptions';
import { EncounterPickerView } from './EncounterPicker';

const number = (id: string, label: string, value: number) => <NumberField id={id} label={label} value={value} onChange={fn()} />;

const meta = {
	title: 'Features/Encounter/EncounterPicker',
	component: EncounterPickerView,
	tags: ['autodocs'],
	args: {
		duration: (
			<>
				{number('story-duration', 'Duration', 180)}
				{number('story-duration-variation', 'Duration +/-', 5)}
			</>
		),
		execute: (
			<>
				{number('story-execute-20', 'Execute Duration (20%)', 20)}
				{number('story-execute-35', 'Execute Duration (35%)', 35)}
			</>
		),
		preset: (
			<ChoiceField
				id="story-preset"
				label="Encounter Preset"
				options={[
					{ value: -1, label: 'Custom' },
					{ value: 0, label: 'Black Temple/Illidan Stormrage' },
				]}
				value={0}
				onChange={fn()}
			/>
		),
		targetInputs: <EncounterOptions encounter={makeStoryEncounter([makeDynamicBossTarget()])} />,
	},
	argTypes: {
		duration: { control: false },
		execute: { control: false },
		preset: { control: false },
		allies: { control: false },
		minBaseDamage: { control: false },
		targetInputs: { control: false },
	},
	render: args => (
		<div className="max-w-90">
			<EncounterPickerView {...args} />
		</div>
	),
} satisfies Meta<typeof EncounterPickerView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Tank: Story = { args: { minBaseDamage: number('story-min-base-damage', 'Min Base Damage', 4192) } };

/** A target with no inputs leaves the Encounter options group out. */
export const WithoutTargetInputs: Story = { args: { targetInputs: <EncounterOptions encounter={makeStoryEncounter([TargetProto.create()])} /> } };
