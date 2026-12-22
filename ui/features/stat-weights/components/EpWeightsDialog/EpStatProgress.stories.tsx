import type { Meta, StoryObj } from '@storybook/react-vite';

import { EpStatProgress } from './EpStatProgress';

const meta = {
	title: 'Features/StatWeights/EpWeightsDialog/Components/EpStatProgress',
	component: EpStatProgress,
	tags: ['autodocs'],
	args: {
		rows: [
			{ name: 'Strength', done: true, progress: 1 },
			{ name: 'Agility', done: true, progress: 1 },
			{ name: 'Hit', done: false, progress: 0.03 },
			{ name: 'Crit', done: false, progress: 0.16 },
			{ name: 'Haste', done: false, progress: 0.67 },
		],
	},
	decorators: [
		Story => (
			<div className="w-96 bg-surface p-4">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EpStatProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {};

/** Before the first round is decided no stat has a ±, so no line has moved. */
export const BeforeTheFirstRound: Story = {
	args: { rows: ['Strength', 'Agility', 'Hit', 'Crit', 'Haste'].map(name => ({ name, done: false, progress: 0 })) },
};

/** A fixed count runs every stat through it in the same rounds, so the lines move in step. */
export const FixedCount: Story = {
	args: { rows: ['Strength', 'Agility', 'Hit', 'Crit', 'Haste'].map(name => ({ name, done: false, progress: 0.4 })) },
};
