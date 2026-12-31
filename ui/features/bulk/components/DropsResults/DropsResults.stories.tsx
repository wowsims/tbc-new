import i18n from '@i18n/config';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsCardsFixture, dropsRowsFixture } from '@testing/storybook/fixtures/bulk-drops';
import { dropsResultRow as row } from '@testing/storybook/fixtures/bulk-result-cells';
import { Box } from '@ui-kit/Box';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { expect, fn, userEvent, within } from 'storybook/test';

import { BulkRankingList } from '../BulkRankingList';
import { DropsSlotSection } from '../DropsSlotSection';
import { DropsSourceCardView } from '../DropsSourceCard';
import { DropsSummaryView } from '../DropsSummary';
import { DropsResultsView } from './DropsResults';

const cards = dropsCardsFixture();
const rows = dropsRowsFixture();

const DPS = i18n.t('sidebar.results.metrics.dps.label');

const summary = (
	<DropsSummaryView
		current={{ avg: 750, plusMinus: 2 }}
		bestDrop={{ name: "Warp Splinter's Thorn", value: 780, pct: 4 }}
		farmFirst={{ label: 'Warp Splinter', detail: 'The Botanica', upgrades: 2, total: 5 }}
		unit={DPS}
		currentLabel={i18n.t('bulk_tab.results.current_gear')}
	/>
);

const meta = {
	title: 'Features/Bulk/DropsResults',
	component: DropsResultsView,
	tags: ['autodocs'],
	args: {
		baselineNote: null,
		skippedNote: null,
		summary,
		view: 'sources',
		onViewChange: fn(),
		order: 'recommended',
		combinedOrder: false,
		onOrderChange: fn(),
		itemOrder: 'gain',
		onItemOrderChange: fn(),
		hideDowngrades: false,
		onHideDowngradesChange: fn(),
		downgrades: 1,
		filter: null,
		cards: cards.map(card => <DropsSourceCardView key={card.label.label} {...card} />),
		items: <BulkRankingList chains={rows.map(entry => [entry])} renderRow={row} boxed />,
	},
	argTypes: {
		summary: { control: false },
		cards: { control: false },
		items: { control: false },
		filter: { control: false },
		baselineNote: { control: false },
		skippedNote: { control: false },
	},
} satisfies Meta<typeof DropsResultsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sources: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole('button', { name: i18n.t('bulk_tab.drops.results.view.items') }));
		await expect(args.onViewChange).toHaveBeenCalledWith('items');
	},
};

/** A run with Combined gain offers that order too. An order other than Recommended hides the cards' rank. */
export const OrderedByCombinedGain: Story = {
	args: {
		order: 'combined',
		combinedOrder: true,
		cards: cards.map(card => <DropsSourceCardView key={card.label.label} {...card} rank={null} />),
	},
};

export const Items: Story = { args: { view: 'items' } };

/** An item that upgrades in both ring slots lists a row for each. */
export const ItemsTwoUpgradeRows: Story = {
	args: {
		view: 'items',
		items: (
			<BulkRankingList
				chains={[rows[0], rows[1], { ...rows[1], label: { ...rows[1].label!, slot: 'Finger 2' }, avg: 762.1 }, ...rows.slice(2)].map(entry => [entry])}
				renderRow={row}
				boxed
			/>
		),
	},
};

/** By slot: the current gear's row on top, then a box per slot group, best gain first within it, two per row from `xl`. */
export const ItemsBySlot: Story = {
	args: {
		view: 'items',
		itemOrder: 'slot',
		items: (
			<>
				<Box className="mb-6">{row(rows[3])}</Box>
				<div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
					<DropsSlotSection label="Hands" upgrades={1} chains={[[rows[2]], [rows[4]]]} renderRow={row} />
					<DropsSlotSection
						label="Rings"
						upgrades={1}
						chains={[[rows[1], { ...rows[1], label: { ...rows[1].label!, slot: 'Finger 2' }, avg: 764.2 }]]}
						renderRow={row}
					/>
					<DropsSlotSection label="Weapons" upgrades={1} chains={[[rows[0]]]} renderRow={row} />
				</div>
			</>
		),
	},
};

export const FilteredBySource: Story = {
	args: {
		view: 'items',
		filter: { label: 'Warp Splinter', onClear: fn() },
		items: <BulkRankingList chains={[[rows[0]], [rows[2]]]} renderRow={row} boxed />,
	},
};

/** The worn gear changed after the run: the notice says so and offers the run again, and the summary dims. */
export const StaleGear: Story = {
	args: {
		stale: {
			title: i18n.t('bulk_tab.drops.results.stale.title'),
			text: i18n.t('bulk_tab.drops.results.stale.gear'),
			action: (
				<Button size="sm" className="mt-2">
					{i18n.t('bulk_tab.drops.results.run_again')}
				</Button>
			),
		},
	},
};

/** The selection changed under the run's gear. */
export const StaleSelection: Story = {
	args: {
		stale: {
			title: i18n.t('bulk_tab.drops.results.stale.title'),
			text: i18n.t('bulk_tab.drops.results.stale.setup_count', { from: 40, to: 657 }),
			action: (
				<Button size="sm" className="mt-2">
					{i18n.t('bulk_tab.drops.results.run_again')}
				</Button>
			),
		},
	},
};

/** Every card dimmed: no item beat the current gear. */
export const NoUpgrade: Story = {
	args: {
		summary: (
			<DropsSummaryView
				current={{ avg: 750, plusMinus: 2 }}
				bestDrop={null}
				farmFirst={null}
				unit={DPS}
				currentLabel={i18n.t('bulk_tab.results.current_gear')}
			/>
		),
		cards: cards.slice(2).map(card => <DropsSourceCardView key={card.label.label} {...card} />),
	},
};

/** The run gemmed the gear it compared against, and left items out for failing a stat constraint. */
export const RegemmedAndSkipped: Story = {
	args: {
		baselineNote: (
			<p className="mb-0">
				<Icon name="circle-info" className="mr-1" />
				{i18n.t('bulk_tab.drops.results.baseline_gems.regemmed')}{' '}
				<Button variant="link" className="align-baseline">
					{i18n.t('bulk_tab.drops.results.baseline_gems.equip')}
				</Button>
			</p>
		),
		skippedNote: (
			<p className="mb-0">
				<Icon name="filter" className="mr-1" />
				{i18n.t('bulk_tab.drops.results.skipped_items', { skipped: 3, total: 19 })}
			</p>
		),
	},
};
