import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeUIItem } from '@testing/storybook/fixtures/protos';

import { DropsItemIcon } from './DropsItemIcon';

const felstriker = makeUIItem({ id: 2001, name: 'Felstriker', icon: 'inv_sword_39', ilvl: 63 });

const meta = {
	title: 'Features/Bulk/DropsItemIcon',
	component: DropsItemIcon,
	tags: ['autodocs'],
	args: { id: felstriker.id, item: felstriker, name: felstriker.name, size: 'md' },
	argTypes: { item: { control: false } },
} satisfies Meta<typeof DropsItemIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** An item the database names no icon for takes the one the tooltip files name, or else the one Wowhead's lookup gives. */
export const NoDatabaseIcon: Story = { args: { item: { ...felstriker, icon: '' } } };

/** An item the database does not hold shows no item level. */
export const NotInDatabase: Story = { args: { item: undefined, name: '#2001' } };
