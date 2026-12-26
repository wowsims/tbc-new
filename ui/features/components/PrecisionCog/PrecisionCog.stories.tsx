import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@ui-kit/Button';
import { ButtonGroup } from '@ui-kit/ButtonGroup';

import { PrecisionCog } from './PrecisionCog';

const meta = {
	title: 'Features/PrecisionCog',
	component: PrecisionCog,
	tags: ['autodocs'],
	args: {
		disabled: false,
		testId: 'story-precision-cog',
		children: <p className="mb-0 text-sm">The run's precision fields</p>,
	},
	argTypes: { children: { control: false } },
	decorators: [
		Story => (
			<ButtonGroup className="flex w-64">
				<Button className="w-full">Simulate</Button>
				<Story />
			</ButtonGroup>
		),
	],
} satisfies Meta<typeof PrecisionCog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Disabled: Story = { args: { disabled: true } };
