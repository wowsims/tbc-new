import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { Pill, PillButton, type PillSize, type PillTone } from './Pill';

const TONES: Array<PillTone> = ['neutral', 'positive', 'negative', 'warning', 'primary'];
const SIZES: Array<PillSize> = ['xs', 'sm', 'md'];

const meta = {
	title: 'Kit/Pill',
	component: Pill,
	tags: ['autodocs'],
	args: { children: '+4.21 vs ref' },
	argTypes: {
		tone: { control: 'select', options: TONES },
		size: { control: 'select', options: SIZES },
		rounded: { control: 'select', options: ['full', 'xs'] },
		count: { control: 'boolean' },
	},
} satisfies Meta<typeof Pill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Tones: Story = {
	render: args => (
		<div className="flex flex-wrap gap-2">
			{TONES.map(tone => (
				<Pill key={tone} {...args} tone={tone}>
					{tone}
				</Pill>
			))}
		</div>
	),
};

export const Squared: Story = {
	args: { rounded: 'xs' },
};

// A one-digit count is as wide as it is tall. A longer one grows.
export const Count: Story = {
	render: args => (
		<div className="flex items-center gap-2">
			{[3, 12, 148].map(count => (
				<Pill key={count} {...args} size="xs" count>
					{count}
				</Pill>
			))}
		</div>
	),
};

export const Matrix: Story = {
	render: args => (
		<div className="grid grid-cols-5 items-center gap-2">
			{SIZES.flatMap(size =>
				TONES.map(tone => (
					<Pill key={`${size}-${tone}`} {...args} tone={tone} size={size}>
						{size}
					</Pill>
				)),
			)}
		</div>
	),
};

/** `PillButton`, for a pill that toggles something. */
export const Pressable: Story = {
	render: ({ tone, size, rounded, children }) => (
		<PillButton tone={tone} size={size} rounded={rounded} aria-pressed={false} onClick={fn()}>
			{children}
		</PillButton>
	),
};
