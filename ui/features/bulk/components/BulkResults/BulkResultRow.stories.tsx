import i18n from '@i18n/config';
import { warriorTalentsConfig } from '@sim/talents/warrior';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { bulkResultItemCell } from '@testing/storybook/fixtures/bulk-result-cells';
import { fn } from 'storybook/test';

import { BulkResultRowView } from './BulkResultRow';

const meta = {
	title: 'Features/Bulk/BulkResults/BulkResultRow',
	component: BulkResultRowView,
	tags: ['autodocs'],
	args: {
		showDamage: true,
		avg: 1412.37,
		plusMinus: 11.8,
		isBase: false,
		delta: { text: '+42.10 (3.07%)', tone: 'positive' },
		significance: 'Difference is significantly different (Z = 5.214).',
		onEquip: fn(),
		children: [
			bulkResultItemCell('inv_sword_74', 'Spiteblade', 115, 'Main Hand'),
			bulkResultItemCell('inv_jewelry_ring_ahnqiraj_05', 'Ring of a Thousand Marks', 125, 'Ring 1'),
		],
	},
	argTypes: {
		children: { control: false },
		delta: { control: 'object' },
		talents: { control: 'object' },
		rotation: { control: 'object' },
		settings: { control: 'object' },
	},
} satisfies Meta<typeof BulkResultRowView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Upgrade: Story = {};

export const Downgrade: Story = { args: { avg: 1351.02, delta: { text: '-19.25 (1.40%)', tone: 'negative' } } };

export const NotSignificant: Story = {
	args: { avg: 1372.9, delta: { text: '+2.63 (0.19%)', tone: null }, significance: 'Difference is not significantly different (Z = 0.311).' },
};

/** The current gear: labelled instead of compared, with no item cells and no equip button. */
export const CurrentGear: Story = { args: { avg: 1370.27, isBase: true, children: null } };

/** The row's gems leave its meta gem without its colors, so it gives nothing. */
export const InactiveMetaGem: Story = { args: { metaInactive: true } };

/** A Drops run that gemmed the gear it compares against names its row so. */
export const RegemmedBaseline: Story = {
	args: { avg: 1370.27, isBase: true, baseLabel: i18n.t('bulk_tab.results.current_gear_regemmed'), children: null },
};

export const DamageHidden: Story = { args: { showDamage: false } };

/** The row's gear is worn now, as after Equip on a Drops row. */
export const Equipped: Story = { args: { equipped: true } };

/** A Builds row: its gear setup with the enchants it changes, then its talents, rotation and settings above the gear. */
export const Build: Story = {
	args: {
		gearSetup: 'P1 Fury',
		enchants: ['Back: Enchant Cloak - Greater Agility'],
		talents: { label: 'Arms', talentsString: '32005011352010500221-0550000500521203', config: warriorTalentsConfig },
		rotation: { label: 'Opener' },
		settings: { label: 'Pre-BiS - Fury' },
	},
};

/** A named bundle's Builds row: the name in place of the four pills, its parts listed on hover, and the enchant count after it. */
export const NamedBuild: Story = {
	args: { ...Build.args, bundle: 'Arms opener' },
};

/** A Builds row that wears the current gear with other talents: no gear changes, but a difference and an equip button for the build. */
export const CurrentGearOtherTalents: Story = {
	args: {
		avg: 1388.4,
		delta: { text: '+18.13 (1.32%)', tone: 'positive' },
		gearSetup: 'Current gear',
		talents: { label: 'Arms', talentsString: '32005011352010500221-0550000500521203', config: warriorTalentsConfig },
		rotation: { label: 'Current rotation' },
		settings: { label: 'Current settings' },
		gearUnchanged: true,
		children: null,
	},
};

const FURY_TALENTS = { label: 'Fury', talentsString: '3400502130201-05050005505012050115', config: warriorTalentsConfig };

/** The best row standing as the reference when the batch did not sim the current setup: no delta, but its items and equip button. */
export const BestAsReference: Story = {
	args: {
		isReference: true,
		gearSetup: 'Pre-BiS (Fury)',
		talents: FURY_TALENTS,
		rotation: { label: 'Fury APL' },
		settings: { label: 'Pre-BiS - Fury' },
	},
};

/** A ranking with the Current bundle unticked: the best row is the reference, and every other row shows its loss against it. */
export const RankingAgainstBest: Story = {
	render: args => (
		<div>
			<BulkResultRowView
				{...args}
				isReference
				gearSetup="Pre-BiS (Fury)"
				talents={FURY_TALENTS}
				rotation={{ label: 'Fury APL' }}
				settings={{ label: 'Pre-BiS - Fury' }}
			/>
			<BulkResultRowView
				{...args}
				avg={1405.61}
				delta={{ text: '-6.76 (0.48%)', tone: null }}
				significance="Difference is not significantly different (Z = 0.402)."
				gearSetup="Pre-BiS (Fury)"
				enchants={['Back: Enchant Cloak - Greater Agility']}
				talents={FURY_TALENTS}
				rotation={{ label: 'Fury APL' }}
				settings={{ label: 'Pre-BiS - Fury' }}
			/>
			<BulkResultRowView
				{...args}
				avg={1351.02}
				delta={{ text: '-61.35 (4.34%)', tone: 'negative' }}
				significance="Difference is significantly different (Z = 3.671)."
				gearSetup="Pre-BiS (Arms)"
				talents={{ label: 'Arms', talentsString: '32005011352010500221-0550000500521203', config: warriorTalentsConfig }}
				rotation={{ label: 'Arms APL' }}
				settings={{ label: 'Pre-BiS - Arms' }}
			/>
		</div>
	),
};

/** The widest DPS line the column is sized for, next to a row with all seventeen slots changed, wrapping across the remaining width. */
export const WidestValueAllSlots: Story = {
	args: {
		avg: 9999.99,
		plusMinus: 1,
		delta: { text: '+1,234.56 (14.08%)', tone: 'positive' },
		children: Array.from({ length: 17 }, (_, index) =>
			bulkResultItemCell(index % 2 ? 'inv_jewelry_ring_ahnqiraj_05' : 'inv_sword_74', `Item ${index + 1}`, 115, `Slot ${index + 1}`),
		),
	},
};
