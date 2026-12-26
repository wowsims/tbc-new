import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

import { Switch, type SwitchProps } from './Switch';

const StatefulSwitch = ({ value: initial, onChange, ...props }: SwitchProps) => {
	const [value, setValue] = useState(initial);
	return (
		<Switch
			{...props}
			value={value}
			onChange={next => {
				setValue(next);
				onChange(next);
			}}
		/>
	);
};

const meta = {
	title: 'Kit/Switch',
	component: Switch,
	tags: ['autodocs'],
	args: { value: false, onChange: fn(), label: 'Static' },
	argTypes: {
		labelPlacement: { control: 'select', options: ['start', 'end'] },
		size: { control: 'select', options: ['xs', 'sm', 'md'] },
		tone: { control: 'select', options: ['accent', 'neutral'] },
	},
	render: args => <StatefulSwitch {...args} />,
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		const control = within(canvasElement).getByRole('switch', { name: 'Static' });
		await userEvent.click(control);
		await expect(args.onChange).toHaveBeenCalledWith(true);
		await expect(control).toHaveAttribute('aria-checked', 'true');
	},
};

export const LabelAtStart: Story = { args: { labelPlacement: 'start' } };

export const Sizes: Story = {
	render: args => (
		<div className="flex flex-col items-start gap-2">
			{(['xs', 'sm', 'md'] as const).map(size => (
				<StatefulSwitch key={size} {...args} label={`Static (${size})`} size={size} />
			))}
		</div>
	),
};

export const Tones: Story = {
	args: { value: true },
	render: args => (
		<div className="flex flex-col items-start gap-2">
			{(['accent', 'neutral'] as const).map(tone => (
				<StatefulSwitch key={tone} {...args} label={tone} tone={tone} />
			))}
		</div>
	),
};

export const Disabled: Story = { args: { disabled: true, value: true } };

export const WithoutLabel: Story = { args: { label: undefined, 'aria-label': 'Static values' } };
