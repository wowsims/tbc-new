import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { DropsSummaryView } from './DropsSummary';

const meta = {
	title: 'Features/Bulk/DropsSummary',
	component: DropsSummaryView,
	tags: ['autodocs'],
	args: {
		current: { avg: 750, plusMinus: 2 },
		bestDrop: { name: "Warp Splinter's Thorn", value: 780, pct: 4 },
		farmFirst: { label: 'Warp Splinter', detail: 'The Botanica', upgrades: 2, total: 5 },
		unit: i18n.t('sidebar.results.metrics.dps.label'),
		currentLabel: i18n.t('bulk_tab.results.current_gear'),
	},
	argTypes: { current: { control: 'object' }, bestDrop: { control: 'object' }, farmFirst: { control: 'object' } },
} satisfies Meta<typeof DropsSummaryView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The run gemmed the gear it compares against. */
export const RegemmedBaseline: Story = { args: { currentLabel: i18n.t('bulk_tab.results.current_gear_regemmed') } };

export const NoUpgrade: Story = { args: { bestDrop: null, farmFirst: null } };

/** No card holds an upgrade, as when no selected source reaches the best drop. */
export const BestDropWithoutCard: Story = { args: { farmFirst: null } };
