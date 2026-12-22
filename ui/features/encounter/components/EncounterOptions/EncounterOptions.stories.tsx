import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeDynamicBossTarget, makeStoryEncounter } from '@testing/storybook/fixtures/encounter';
import { expect, within } from 'storybook/test';

import { EncounterOptions } from './EncounterOptions';

const meta = {
	title: 'Features/Encounter/EncounterOptions',
	component: EncounterOptions,
	tags: ['autodocs'],
	args: { encounter: makeStoryEncounter([makeDynamicBossTarget()]) },
	argTypes: { encounter: { control: false } },
	render: args => (
		<div className="max-w-90">
			<EncounterOptions {...args} />
		</div>
	),
} satisfies Meta<typeof EncounterOptions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Dynamic Boss preset's inputs at the sidebar's phone width: five fields two to a row, the checkbox in the flags row below them. */
export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByTestId('target-input-picker-root')).toHaveLength(6);
		await expect(canvas.getByText('Apply debuffs to adds')).toBeInTheDocument();
	},
};

/** With the checkbox off, the two debuff fields it shows drop out. */
export const DebuffsOff: Story = {
	args: { encounter: makeStoryEncounter([makeDynamicBossTarget({ applyDebuffs: false })]) },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByTestId('target-input-picker-root')).toHaveLength(4);
	},
};
