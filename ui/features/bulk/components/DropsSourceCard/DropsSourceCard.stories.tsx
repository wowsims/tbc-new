import type { Meta, StoryObj } from '@storybook/react-vite';
import { dropsCardsFixture } from '@testing/storybook/fixtures/bulk-drops';
import { makeUIItem } from '@testing/storybook/fixtures/protos';
import { expect, fn, userEvent, within } from 'storybook/test';

import { DropsSourceCardView } from './DropsSourceCard';

const [top, second, none] = dropsCardsFixture();

const meta = {
	title: 'Features/Bulk/DropsSourceCard',
	component: DropsSourceCardView,
	tags: ['autodocs'],
	args: top,
	argTypes: { strip: { control: 'object' }, label: { control: 'object' }, best: { control: 'object' } },
	decorators: [
		Story => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropsSourceCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

const onEquip = fn();

// A worn item shows "Equipped" in its strip slot. Every other icon carries a [+] that equips it.
export const Default: Story = {
	args: { onFilter: fn(), strip: top.strip.map(entry => (entry.gainPct === null ? entry : { ...entry, onEquip })) },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByTestId('drops-source-filter-button'));
		await expect(args.onFilter).toHaveBeenCalledOnce();
		await userEvent.click(canvas.getAllByTestId('drops-source-equip')[0]);
		await expect(onEquip).toHaveBeenCalledOnce();
		await expect(args.onFilter).toHaveBeenCalledOnce();
	},
};

export const AllUpgrades: Story = { args: second };

/** The source's upgrades simmed together as one set. The (i) names the items in it. */
export const CombinedGain: Story = {
	args: {
		...second,
		combined: {
			value: 768.2,
			pct: 2.43,
			marginPct: 0.12,
			proven: true,
			items: ['Ring of a Thousand Marks', 'Gloves of Centering'],
			leftOut: [],
			failsConstraints: false,
		},
	},
};

/** Two hand upgrades cannot both be worn, so the set leaves the smaller one out and says so. */
export const CombinedGainPartial: Story = {
	args: {
		...second,
		strip: [
			...second.strip,
			{
				itemId: 28518,
				item: makeUIItem({ id: 28518, name: 'Iron Gauntlets of the Maiden', icon: 'inv_gauntlets_29', ilvl: 115 }),
				randomSuffix: null,
				name: 'Iron Gauntlets of the Maiden',
				gainPct: 0.2,
				upgrade: true,
			},
		],
		upgrades: 3,
		total: 3,
		combined: {
			value: 768.2,
			pct: 2.43,
			marginPct: 0.12,
			proven: true,
			items: ['Ring of a Thousand Marks', 'Gloves of Centering'],
			leftOut: ['Iron Gauntlets of the Maiden'],
			failsConstraints: false,
		},
	},
};

/** A set whose gain stays within the sim's error: grey, and the (i) says it is not proven. */
export const CombinedGainUnproven: Story = {
	args: {
		...second,
		combined: {
			value: 752.1,
			pct: 0.06,
			marginPct: 0.11,
			proven: false,
			items: ['Ring of a Thousand Marks', 'Gloves of Centering'],
			leftOut: [],
			failsConstraints: false,
		},
	},
};

/** A set whose final stats fail a stat constraint: the card says so in place of the unproven note. */
export const CombinedGainFailsConstraints: Story = {
	args: {
		...second,
		combined: {
			value: 768.2,
			pct: 2.43,
			marginPct: 0.12,
			proven: true,
			items: ['Ring of a Thousand Marks', 'Gloves of Centering'],
			leftOut: [],
			failsConstraints: true,
		},
	},
};

export const Filtering: Story = { args: { filtering: true } };

/** An upgrade card with its rank hidden, as every order but Recommended shows it. */
export const Unranked: Story = { args: { rank: null } };

/** No upgrade: the card dims and names no best gain. */
export const NoUpgrade: Story = { args: none };

const noIcon = (id: number, name: string, ilvl: number) => ({ itemId: id, item: makeUIItem({ id, name, icon: '', ilvl }), randomSuffix: null, name });

/** Items with no icon keep their tile and item level, so each % stays under its own item. */
export const MissingIcons: Story = {
	args: {
		...none,
		label: { label: 'Nethermancer Sepethrea', detail: 'The Mechanar' },
		strip: [
			{ ...noIcon(1, 'Missing icon', 61), gainPct: -3.43, upgrade: false },
			{ ...second.strip[0], itemId: 2, gainPct: -18.2, upgrade: false },
			{ ...noIcon(3, 'Missing icon too', 63), gainPct: -25.35, upgrade: false },
			{ ...noIcon(4, 'Worn, missing icon', 58), gainPct: null, upgrade: false },
		],
		total: 4,
	},
};
