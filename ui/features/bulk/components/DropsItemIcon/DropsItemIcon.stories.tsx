import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeUIItem } from '@testing/storybook/fixtures/protos';

import { DropsItemIcon } from './DropsItemIcon';

const thorn = makeUIItem({ id: 28345, name: "Warp Splinter's Thorn", icon: 'inv_weapon_shortblade_57', ilvl: 115 });

const meta = {
	title: 'Features/Bulk/DropsItemIcon',
	component: DropsItemIcon,
	tags: ['autodocs'],
	args: { id: thorn.id, item: thorn, name: thorn.name, size: 'md' },
	argTypes: { item: { control: false } },
} satisfies Meta<typeof DropsItemIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** An item the database names no icon for takes the one the tooltip files name, or else the one Wowhead's lookup gives. */
export const NoDatabaseIcon: Story = { args: { item: { ...thorn, icon: '' } } };

/** An item the database does not hold shows no item level. */
export const NotInDatabase: Story = { args: { item: undefined, name: '#28345' } };
