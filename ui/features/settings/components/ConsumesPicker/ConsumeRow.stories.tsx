import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyIcon, StoryIconEnum } from '@testing/storybook/fixtures/settings_reforge_bulk';
import { IconRow } from '@ui-kit/IconRow';

import { ConsumeRowView } from './ConsumeRow';

const FLASKS = [
	{ value: 0, tooltip: 'None' },
	{ value: 1, icon: storyIcon('inv_potion_117', 'Flask of Relentless Assault', 'item', 22854) },
	{ value: 2, icon: storyIcon('inv_potion_41', 'Flask of Supreme Power', 'item', 13512) },
];

const BATTLE_ELIXIRS = [
	{ value: 0, tooltip: 'None' },
	{ value: 1, icon: storyIcon('inv_potion_127', 'Elixir of Major Agility', 'item', 22831) },
	{ value: 2, icon: storyIcon('inv_potion_147', 'Elixir of Major Strength', 'item', 22824) },
];

const GUARDIAN_ELIXIRS = [
	{ value: 0, tooltip: 'None' },
	{ value: 1, icon: storyIcon('inv_potion_122', 'Elixir of Major Defense', 'item', 22834) },
	{ value: 2, icon: storyIcon('inv_potion_155', 'Elixir of Draenic Wisdom', 'item', 32067) },
];

const meta = {
	title: 'Features/Settings/ConsumeRow',
	component: ConsumeRowView,
	tags: ['autodocs'],
	args: {
		label: 'Elixirs',
		nowrap: true,
		hidden: false,
		children: (
			<IconRow className="justify-end">
				<StoryIconEnum options={FLASKS} />
				<StoryIconEnum options={BATTLE_ELIXIRS} initial={1} />
				<StoryIconEnum options={GUARDIAN_ELIXIRS} initial={1} />
			</IconRow>
		),
	},
	argTypes: { children: { control: false } },
} satisfies Meta<typeof ConsumeRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One battle and one guardian elixir, or a flask in their place. */
export const Default: Story = {};

/** Swatches that wrap onto a second line leave the caption level with the first. */
export const Wrapped: Story = {
	decorators: [
		Story => (
			<div className="w-72">
				<Story />
			</div>
		),
	],
	args: {
		children: (
			<IconRow className="justify-end">
				{[FLASKS, BATTLE_ELIXIRS, GUARDIAN_ELIXIRS, FLASKS, BATTLE_ELIXIRS, GUARDIAN_ELIXIRS].map((options, index) => (
					<StoryIconEnum key={index} options={options} initial={1} />
				))}
			</IconRow>
		),
	},
};

/** A row whose pickers all hide stays mounted with the `hidden` utility, so the canvas is empty. */
export const Hidden: Story = { args: { hidden: true } };
