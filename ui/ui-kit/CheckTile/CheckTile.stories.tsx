import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@ui-kit/Button';
import { DisclosureChevron } from '@ui-kit/Icon';
import { Pill } from '@ui-kit/Pill';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';

import { CheckTile, type CheckTileProps } from './CheckTile';

const CheckTileStory = ({ value: initialValue, onChange, ...props }: CheckTileProps) => {
	const [value, setValue] = useState(initialValue);
	return (
		<CheckTile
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
	title: 'Kit/CheckTile',
	component: CheckTile,
	tags: ['autodocs'],
	args: {
		title: <span className="truncate font-semibold">Blackrock Spire</span>,
		meta: '24 items · 3 sources',
		value: false,
		onChange: fn(),
		size: 'xs',
		className: 'border border-border p-2',
	},
	argTypes: {
		title: { control: false },
		meta: { control: false },
		leading: { control: false },
		trailing: { control: false },
		value: { control: false },
		size: { control: 'inline-radio', options: ['xs', 'sm', 'md'] },
	},
	decorators: [
		Story => (
			<div className="grid max-w-80">
				<Story />
			</div>
		),
	],
	render: args => <CheckTileStory {...args} />,
} satisfies Meta<typeof CheckTile>;

export default meta;
type Story = StoryObj<typeof meta>;

// A press anywhere on the tile ticks it.
export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByText('24 items · 3 sources'));
		await expect(args.onChange).toHaveBeenLastCalledWith(true);
	},
};

export const Checked: Story = { args: { value: true } };

// Partly ticked: a press ticks the rest.
export const Mixed: Story = { args: { indeterminate: true, meta: '9 of 24 items · 1 of 3 sources' } };

export const Disabled: Story = { args: { disabled: true, value: true } };

// A control at the end keeps its own press: here the button that folds out the tile's parts.
export const WithTrailingControl: Story = {
	args: {
		className: 'items-start border border-border p-2',
		trailing: (
			<Button iconOnly aria-label="Show sources" className="shrink-0 text-gray-400">
				<DisclosureChevron open={false} className="size-4" />
			</Button>
		),
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole('button', { name: 'Show sources' }));
		await expect(args.onChange).not.toHaveBeenCalled();
	},
};

// A list row: an icon before the title, a badge beside it, and tags at the end, the box named by the item alone.
export const Row: Story = {
	args: {
		className: 'px-1 hover:bg-gray-800',
		'aria-label': 'Reiver Claws',
		title: (
			<>
				<span className="min-w-0 truncate text-base text-quality-epic">Reiver Claws</span>
				<Pill size="xs" rounded="xs">
					BoE
				</Pill>
			</>
		),
		meta: undefined,
		leading: <span aria-hidden className="size-8 shrink-0 border border-border bg-surface" />,
		trailing: (
			<Pill size="xs" rounded="xs" className="shrink-0">
				MH
			</Pill>
		),
	},
};

export const Sizes: Story = {
	render: args => (
		<div className="grid gap-2">
			{(['xs', 'sm', 'md'] as const).map(size => (
				<CheckTileStory key={size} {...args} size={size} value title={<span className="truncate font-semibold">Blackrock Spire ({size})</span>} />
			))}
		</div>
	),
};
