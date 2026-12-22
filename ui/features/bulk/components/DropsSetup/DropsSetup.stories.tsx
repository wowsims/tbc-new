import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsItemListFixture, dropsQuickPicksFixture, dropsSelectedKeysFixture, dropsTreeFixture } from '@testing/storybook/fixtures/bulk-drops';
import { fn } from 'storybook/test';

import { dropsSelectedCount } from '../../model/drops/items';
import { DropsItemsCardView } from '../DropsItemsCard';
import { DropsSourcesView } from '../DropsSources';
import { DropsSetupView } from './DropsSetup';

const meta = {
	title: 'Features/Bulk/DropsSetup',
	component: DropsSetupView,
	tags: ['autodocs'],
	args: {
		sources: (
			<DropsSourcesView
				tree={dropsTreeFixture()}
				selectedKeys={dropsSelectedKeysFixture()}
				onNodeSelectedChange={fn()}
				quickPicks={dropsQuickPicksFixture()}
				onQuickPick={fn()}
				onBrowse={fn()}
				items={dropsSelectedCount(dropsItemListFixture().items).total}
				searchRef={{ current: null }}
			/>
		),
		items: <DropsItemsCardView list={dropsItemListFixture()} hidden={new Set()} onChoose={fn()} onShowHidden={fn()} onClear={fn()} />,
		onMissingItemsNoteClose: fn(),
	},
	argTypes: { sources: { control: false }, items: { control: false } },
} satisfies Meta<typeof DropsSetupView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Phone: Story = {
	decorators: [
		Story => (
			<div className="w-full max-w-96">
				<Story />
			</div>
		),
	],
};
