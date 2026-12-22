import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { IconPicker } from '@ui-kit/IconPicker';
import { fn } from 'storybook/test';

import { IconRow } from './IconRow';

const ICONS = 'https://wow.zamimg.com/images/wow/icons/large';
const icon = (file: string, name: string, itemId: number): ResolvedIcon => ({
	iconUrl: `${ICONS}/${file}.jpg`,
	name,
	href: `https://www.wowhead.com/tbc/item=${itemId}`,
});

const CONSUMES = [
	icon('inv_potion_117', 'Flask of Relentless Assault', 22854),
	icon('inv_potion_127', 'Elixir of Major Agility', 22831),
	icon('inv_misc_fish_16', 'Spicy Crawdad', 27667),
	icon('inv_potion_147', 'Elixir of Major Strength', 22824),
];

const meta = {
	title: 'Kit/IconRow',
	component: IconRow,
	tags: ['autodocs'],
	argTypes: {
		className: { control: 'text' },
		children: { control: false },
	},
} satisfies Meta<typeof IconRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	args: {
		children: CONSUMES.map((consume, index) => <IconPicker key={consume.name} states={2} icon={consume} value={index % 2} onChange={fn()} />),
	},
};
