import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { InlineToast } from './InlineToast';

const meta = {
	title: 'Kit/Toast/InlineToast',
	component: InlineToast,
	tags: ['autodocs'],
	args: { variant: 'info', title: 'A local build is available', body: 'Download it to sim faster on this machine.', onClose: fn() },
	argTypes: { variant: { control: 'select', options: ['info', 'success', 'error', 'warning'] }, body: { control: 'text' } },
	decorators: [
		Story => (
			<div className="w-86">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InlineToast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A notice that stays as long as what it describes, with no close button. */
export const Pinned: Story = {
	args: { variant: 'warning', title: 'Next upgrades only', body: 'Each result changes one item on your current gear.', canClose: false },
};
