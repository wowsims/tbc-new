import { InputType, Target as TargetProto, TargetInput } from '@generated/proto/common';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeStoryEncounter } from '@testing/storybook/fixtures/encounter';
import { expect, userEvent, within } from 'storybook/test';

import { TargetsPicker } from './TargetsPicker';

const withInputs = () =>
	TargetProto.create({
		level: 73,
		swingSpeed: 2,
		targetInputs: [
			TargetInput.create({ label: 'Stacks', tooltip: 'Stacks at pull', inputType: InputType.Number, numberValue: 3 }),
			TargetInput.create({ label: 'Enraged', tooltip: 'Starts enraged', inputType: InputType.Bool, boolValue: true }),
		],
	});

const meta = {
	title: 'Features/Encounter/TargetsPicker/TargetsPicker',
	component: TargetsPicker,
	tags: ['autodocs'],
	args: { encounter: makeStoryEncounter([TargetProto.create({ level: 73, swingSpeed: 2 })]) },
	argTypes: { encounter: { control: false } },
} satisfies Meta<typeof TargetsPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One target: its menu offers copy only, because the list keeps at least one target. */
export const Default: Story = {};

/** Two targets, the first declaring two inputs, which list compact under its identity fields. */
export const WithInputs: Story = {
	args: { encounter: makeStoryEncounter([withInputs(), TargetProto.create({ level: 72, swingSpeed: 2 })]) },
};

/** Without threat metrics the third column stays empty. */
export const DamageOnly: Story = {
	args: { encounter: makeStoryEncounter([TargetProto.create({ level: 73 })], { threat: false }) },
};

/** The add button appends a default target. */
export const AddTarget: Story = {
	args: { encounter: makeStoryEncounter([TargetProto.create({ level: 73, swingSpeed: 2 })]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const before = canvas.getAllByTestId('targets-picker-item').length;
		await userEvent.click(canvas.getByTestId('tree-add'));
		await expect(canvas.getAllByTestId('targets-picker-item')).toHaveLength(before + 1);
	},
};
