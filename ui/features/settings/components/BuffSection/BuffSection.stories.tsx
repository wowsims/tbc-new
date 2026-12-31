import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { storyIconInput } from '@testing/storybook/fixtures/option-rows';
import { spellActionId } from '@testing/storybook/fixtures/results-views';
import { storyStatFilter } from '@testing/storybook/fixtures/stat-filters';

import { StatOptionRows } from '../OptionRows/StatOptionRows';
import { BuffSection } from './BuffSection';

const option = (label: string, spellId: number, icon: string, level = 0) => ({
	stats: [],
	config: storyIconInput({ actionId: spellActionId(label, spellId, icon), label, states: 2 }, level),
});

const KINGS = option('Blessing of Kings', 20217, 'spell_magic_magearmor', 1);
const MARK_OF_THE_WILD = option('Mark of the Wild', 9885, 'spell_nature_regeneration', 1);
const FORTITUDE = option('Power Word: Fortitude', 10938, 'spell_holy_wordfortitude');
const SUNDER_ARMOR = option('Sunder Armor', 11597, 'ability_warrior_sunder', 1);
const FAERIE_FIRE = option('Faerie Fire', 9907, 'spell_nature_faeriefire');

const meta = {
	title: 'Features/Settings/BuffSection',
	component: BuffSection,
	tags: ['autodocs'],
	args: { section: 'raid_buffs', empty: false, children: <StatOptionRows options={[KINGS, MARK_OF_THE_WILD, FORTITUDE]} /> },
	decorators: [withSimHost()],
	argTypes: {
		section: { control: 'select', options: ['raid_buffs', 'party_buffs', 'debuffs'] },
		filter: { control: false },
		children: { control: false },
	},
} satisfies Meta<typeof BuffSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RaidBuffs: Story = {};

export const PartyBuffs: Story = { args: { section: 'party_buffs', children: <StatOptionRows options={[KINGS]} /> } };

export const Debuffs: Story = {
	args: {
		section: 'debuffs',
		children: <StatOptionRows options={[SUNDER_ARMOR, FAERIE_FIRE]} />,
		filter: storyStatFilter('debuffs-filter', i18n.t('stat_filters.triggers.debuffs')),
	},
};

export const Empty: Story = { args: { empty: true } };

export const WithStatFilter: Story = { args: { filter: storyStatFilter('buffs-filter', i18n.t('stat_filters.triggers.buffs')) } };
