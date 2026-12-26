import { Tabs } from '@base-ui/react/tabs';
import type { SettingsCardId } from '@features/settings/model/card_summaries';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { settingsCardViews } from '@testing/storybook/fixtures/settings-cards';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import { SettingsTabs, type SettingsTabsProps } from './SettingsTabs';

const Tabbed = ({ open: initial, cards }: SettingsTabsProps) => {
	const [open, setOpen] = useState<SettingsCardId>(initial);
	return (
		<Tabs.Root className="flex flex-col flex-wrap gap-section" value={open} onValueChange={setOpen}>
			<SettingsTabs cards={cards} open={open} />
		</Tabs.Root>
	);
};

const meta = {
	title: 'Features/Settings/SettingsTabs',
	component: SettingsTabs,
	tags: ['autodocs'],
	args: { cards: settingsCardViews({ consumables: { tag: 'Raid night' } }), open: 'character' },
	argTypes: { cards: { control: false } },
	globals: { viewport: { value: 'mobile1', isRotated: false } },
	render: args => <Tabbed {...args} />,
} satisfies Meta<typeof SettingsTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Switches: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('tab', { name: 'Consumables' }));
		await expect(canvas.getByTestId('settings-summary').textContent).toBe('5 selectedRaid night');
	},
};

export const LongText: Story = {
	args: {
		cards: settingsCardViews({
			character: { tag: 'Black Temple, shadow resistance and stamina, healer in group two', lines: ['Night Elf · Leatherworking, Engineering'] },
		}),
	},
};
