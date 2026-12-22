import type { Meta, StoryObj } from '@storybook/react-vite';

import { DropsProgressSteps } from './DropsProgressSteps';

const meta = {
	title: 'Features/Bulk/DropsProgressSteps',
	component: DropsProgressSteps,
	tags: ['autodocs'],
	args: { phases: ['compare', 'combined'], running: 0 },
	decorators: [
		Story => (
			<div className="w-full max-w-96">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsProgressSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Comparing: Story = {};

export const CombinedGain: Story = { args: { running: 1 } };

/** A run that gems the gear and checks the stat constraints first. */
export const GemsAndConstraints: Story = { args: { phases: ['gems', 'constraints', 'compare', 'combined'], running: 1 } };
