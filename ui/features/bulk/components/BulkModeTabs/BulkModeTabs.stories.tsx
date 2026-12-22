import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { bulkMenuModes } from '../../model/mode';
import { BulkModeTabsView } from './BulkModeTabs';

const meta = {
	title: 'Features/Bulk/BulkModeTabs',
	component: BulkModeTabsView,
	tags: ['autodocs'],
	args: {
		modes: bulkMenuModes(false),
		current: 'drops',
		onPick: fn(),
		settingsOpen: false,
		onOpenSettings: fn(),
	},
	argTypes: {
		placement: { control: 'select', options: ['top', 'bottom'] },
	},
	render: args => (
		<header className="flex h-sim-header items-stretch whitespace-nowrap">
			<BulkModeTabsView {...args} />
		</header>
	),
} satisfies Meta<typeof BulkModeTabsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByTestId('bulk-mode-gear'));
		await expect(args.onPick).toHaveBeenCalledWith('gear');
		await userEvent.click(canvas.getByTestId('bulk-mode-settings'));
		await expect(args.onOpenSettings).toHaveBeenCalled();
	},
};

export const PowerTools: Story = { args: { modes: bulkMenuModes(true), current: 'builds' } };

export const SettingsOpen: Story = { args: { settingsOpen: true } };

export const Dock: Story = {
	args: { placement: 'bottom', className: 'h-12 w-full border-t border-border' },
	render: args => (
		<div className="flex w-96 bg-background">
			<BulkModeTabsView {...args} />
		</div>
	),
};
