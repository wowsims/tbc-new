import type { Meta, StoryObj } from '@storybook/react-vite';

import { DropsSourceList } from './DropsSourceList';

const meta = {
	title: 'Features/Bulk/DropsSourceList',
	component: DropsSourceList,
	tags: ['autodocs'],
	args: { sources: ['Warp Splinter', 'Gatewatcher Iron-Hand'] },
	argTypes: { sources: { control: 'object' } },
} satisfies Meta<typeof DropsSourceList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A second source shows "+1" after the first. A tap or a hover on it lists both. */
export const Default: Story = {};

export const OneSource: Story = { args: { sources: ['High Botanist Freywinn'] } };
