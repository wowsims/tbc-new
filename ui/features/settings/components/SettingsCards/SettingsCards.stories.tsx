import { Tabs } from '@base-ui/react/tabs';
import type { SettingsCardId } from '@features/settings/model/card_summaries';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { settingsCardViews } from '@testing/storybook/fixtures/settings-cards';
import { expect, userEvent, within } from 'storybook/test';

import { SettingsCards, type SettingsCardsProps } from './SettingsCards';

const Tabbed = ({ cards, initial = 'character' }: SettingsCardsProps & { initial?: SettingsCardId }) => (
	<Tabs.Root defaultValue={initial}>
		<SettingsCards cards={cards} />
	</Tabs.Root>
);

const meta = {
	title: 'Features/Settings/SettingsCards',
	component: SettingsCards,
	tags: ['autodocs'],
	args: { cards: settingsCardViews() },
	argTypes: { cards: { control: false } },
	render: args => <Tabbed {...args} />,
} satisfies Meta<typeof SettingsCards>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithTags: Story = {
	args: {
		cards: settingsCardViews({ character: { tag: 'Raid night' }, encounter: { tag: 'Hyjal, 3 min' }, consumables: { tag: 'Solo farm' } }),
	},
	render: args => <Tabbed {...args} initial="consumables" />,
	play: async ({ canvasElement }) => {
		const encounter = within(canvasElement).getByRole('tab', { name: /Encounter/ });
		await userEvent.click(encounter);
		await expect(encounter.getAttribute('aria-selected')).toBe('true');
	},
};

export const NothingSet: Story = {
	args: {
		cards: settingsCardViews({
			consumables: { lines: ['None selected'], empty: true, icons: [] },
			buffs: { lines: ['0 buffs · 0 debuffs'], empty: true, icons: [] },
		}),
	},
};

const [, , consumables, buffs] = settingsCardViews();

export const ManyIcons: Story = {
	args: {
		cards: settingsCardViews({
			buffs: { lines: ['31 buffs · 9 debuffs'], icons: Array.from({ length: 40 }, (_, index) => buffs.icons[index % buffs.icons.length]) },
			consumables: {
				lines: ['14 selected'],
				icons: Array.from({ length: 14 }, (_, index) => consumables.icons[index % consumables.icons.length]),
			},
		}),
	},
};

export const LongText: Story = {
	args: {
		cards: settingsCardViews({
			character: {
				tag: 'Hydross with the frost resistance set',
				lines: ['Night Elf · Leatherworking, Engineering', 'Aspect of the Hawk · Trueshot Aura · Ancient Sinew Wrapped Lamina · Timeless Arrow'],
			},
		}),
	},
};

export const NoIcons: Story = { args: { cards: settingsCardViews().map(card => ({ ...card, icons: [] })) } };
