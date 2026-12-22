import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';

import { SimEncounterPickerView } from './SimEncounterPicker';

const meta = {
	title: 'Features/Encounter/SimEncounterPicker',
	component: SimEncounterPickerView,
	tags: ['autodocs'],
	args: { names: ['Gruul', 'Council'], picked: 0, summary: '3:00 ±5s · 1 target', onPick: fn() },
	argTypes: { names: { control: false } },
	decorators: [
		Story => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SimEncounterPickerView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Picked: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByRole('combobox').textContent).toBe('Gruul');
	},
};

// The live encounter matches none of them: it was edited in the Settings tab.
export const Custom: Story = { args: { picked: -1 } };

export const LongName: Story = { args: { names: ['Gruul, three targets, long fight with every add up'], picked: 0 } };

export const NoneSaved: Story = { args: { names: [], picked: -1 } };
