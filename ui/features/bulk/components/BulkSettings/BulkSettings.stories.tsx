import { EnchantPresetsView } from '@features/enchant-presets/components/EnchantPresets/EnchantPresets';
import { SimEncounterPickerView } from '@features/encounter/components/SimEncounterPicker';
import { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Gear } from '@sim/proto/gear';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeStatConstraintsHost } from '@testing/storybook/fixtures/bulk-constraints';
import { makeGemmedHelm } from '@testing/storybook/fixtures/gear';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { useState } from 'react';
import { expect, fn, within } from 'storybook/test';

import { BulkGearSetMenuView } from '../BulkGearSetMenu';
import { BulkGearStripView } from '../BulkGearStrip';
import { BulkStatConstraints } from '../BulkStatConstraints';
import { DropsRunCountView } from '../DropsRunCount';
import { type BulkFreezes, type BulkSettingsAccordion, BulkSettingsView, type BulkSettingsViewProps } from './BulkSettings';
import { BulkTopResultsFieldView } from './BulkTopResultsField';
import { CombinationsCountView } from './CombinationsCount';
import { DropsTargetFieldView } from './DropsTargetField';
import { RankingMetricField } from './RankingMetricField';

const pair = (id: string, label: string, first: [string, ItemSlot], second: [string, ItemSlot]) => ({
	id,
	label,
	options: [
		{ value: -1, label: 'None' },
		{ value: first[1], label: first[0] },
		{ value: second[1], label: second[0] },
	],
	value: -1,
	onChange: fn(),
});

const WEAPON_TYPES = (
	<div>
		<h6>Main hand weapon types</h6>
		<div className="grid grid-cols-2 gap-1">
			{['Sword', 'Axe', 'Mace', 'Dagger'].map(type => (
				<BooleanPicker key={type} id={`story-weapon-type-${type}`} label={type} layout="inline" value={type === 'Sword'} onChange={fn()} />
			))}
		</div>
	</div>
);

const FREEZES: BulkFreezes = {
	items: [
		pair('story-freeze-ring', 'Freeze ring', ['Finger 1', ItemSlot.ItemSlotFinger1], ['Finger 2', ItemSlot.ItemSlotFinger2]),
		pair('story-freeze-trinket', 'Freeze trinket', ['Trinket 1', ItemSlot.ItemSlotTrinket1], ['Trinket 2', ItemSlot.ItemSlotTrinket2]),
	],
	weapon: null,
	onWeaponSlotChange: fn(),
};

const Constraints = () => {
	const [host] = useState(() => makeStatConstraintsHost());
	return (
		<SimHostProvider host={host}>
			<BulkStatConstraints />
		</SimHostProvider>
	);
};

const GROUPS: BulkSettingsAccordion = {
	open: ['freezes'],
	onOpenChange: fn(),
	enchants: (
		<EnchantPresetsView
			presets={[
				{ name: 'Undead', checked: true },
				{ name: 'Demons', checked: false },
			]}
			onCheckedChange={fn()}
			onNew={fn()}
			onEdit={fn()}
			onDelete={fn()}
			dialog={null}
		/>
	),
	constraints: <Constraints />,
	reforge: null,
	freezes: FREEZES,
};

const StatefulBulkSettings = (props: BulkSettingsViewProps) => {
	const [openGroups, setOpenGroups] = useState(props.groups.open);
	return (
		<BulkSettingsView
			{...props}
			groups={{
				...props.groups,
				open: openGroups,
				onOpenChange: groups => {
					setOpenGroups(groups);
					props.groups.onOpenChange(groups);
				},
			}}
		/>
	);
};

const meta = {
	title: 'Features/Bulk/BulkSettings/BulkSettings',
	component: BulkSettingsView,
	tags: ['autodocs'],
	// The strip's item tooltips read the sim.
	decorators: [withSimHost()],
	render: args => <StatefulBulkSettings {...args} />,
	args: {
		topResults: null,
		runEncounter: <SimEncounterPickerView id="bulk-run-encounter" names={['Gruul', 'Council']} picked={0} summary="3:00 ±5s · 1 target" onPick={fn()} />,
		combinationsCount: <CombinationsCountView pending={false} combinations={48} iterations={96000} iterationsLimit={1000000} builds={null} />,
		wornGear: (
			<BulkGearStripView
				gear={new Gear({ [ItemSlot.ItemSlotHead]: makeGemmedHelm() })}
				frozenSlots={[]}
				onOpen={fn()}
				gearSets={<BulkGearSetMenuView presets={[{ key: 'fury', label: 'Pre-BiS (Fury)', active: true, onSelect: fn() }]} saved={[]} />}
			/>
		),
		canRun: true,
		onRun: fn(),
		groups: GROUPS,
		runLabel: 'Find best combination',
		summary: { label: 'Combinations', value: 48, pending: false },
	},
	argTypes: {
		topResults: { control: false },
		runPrecision: { control: false },
		runEncounter: { control: false },
		rankingMetric: { control: false },
		combinationsCount: { control: false },
		wornGear: { control: false },
		groups: { control: false },
	},
} satisfies Meta<typeof BulkSettingsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const DualWield: Story = { args: { groups: { ...GROUPS, freezes: { ...FREEZES, weapon: { value: -1, weaponTypes: WEAPON_TYPES } } } } };

export const CannotRun: Story = { args: { canRun: false } };

/** Nothing to compare yet: the line under the button says what the run still needs. */
export const CannotRunWithHint: Story = { args: { canRun: false, hint: i18n.t('bulk_tab.settings.no_items_hint') } };

/** The Options group holds the stat constraints. */
export const StatConstraints: Story = {
	args: { groups: { ...GROUPS, open: ['options'] } },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByTestId('bulk-stat-constraints-row')).toHaveLength(2);
	},
};

/** A spec with the gem optimizer also gets the Gem settings group. */
export const GemSettings: Story = {
	args: {
		groups: {
			...GROUPS,
			open: ['reforge'],
			reforge: (
				<BooleanPicker
					id="story-unique-gems"
					label={i18n.t('sidebar.buttons.suggest_reforges.disable_unique_gems')}
					layout="inline"
					value={false}
					onChange={fn()}
				/>
			),
		},
	},
	play: async ({ canvasElement }) => {
		const label = i18n.t('sidebar.buttons.suggest_reforges.disable_unique_gems');
		await expect(within(canvasElement).getByRole('checkbox', { name: label })).toBeTruthy();
	},
};

export const PowerTools: Story = { args: { topResults: <BulkTopResultsFieldView value={5} max={5000} onChange={fn()} /> } };

/** A tank with threat metrics shown picks the metric the run ranks on, under the encounter picker, in every mode. */
export const RankingMetric: Story = {
	args: { rankingMetric: <RankingMetricField options={['dps', 'tps', 'dtps', 'tmi']} value="dps" disabled={false} onChange={fn()} /> },
};

export const Builds: Story = {
	args: {
		topResults: <BulkTopResultsFieldView value={0} max={5000} onChange={fn()} />,
		groups: { ...GROUPS, open: ['options'], enchants: null, freezes: null },
		runEncounter: null,
		wornGear: null,
		combinationsCount: (
			<CombinationsCountView
				pending={false}
				combinations={0}
				iterations={0}
				iterationsLimit={1000000}
				builds={{ setups: 6, bundles: 3, encounters: 2, runs: 6, builds: 12, totalIterations: 240000, largestRequestIterations: 60000 }}
			/>
		),
	},
};

export const Drops: Story = {
	args: {
		groups: { ...GROUPS, open: ['enchants'], freezes: null },
		rankingMetric: RankingMetric.args?.rankingMetric,
		runLabel: 'Find next upgrade',
		combinationsCount: (
			<DropsRunCountView
				pending={false}
				selected={12}
				twoHanderSkipped={0}
				candidates={19}
				iterations={380000}
				iterationsLimit={1000000}
				error={null}
				combinedGain={false}
				onCombinedGainChange={fn()}
				regemmed
			/>
		),
	},
};

/** With power tools on, a cog beside the run button opens Drops' own Target ±. */
export const DropsPowerTools: Story = {
	args: { ...Drops.args, runPrecision: { field: <DropsTargetFieldView value={0.1} onChange={fn()} />, disabled: false } },
};

/** On a phone the dock lays the parts out: the count and the run button on its bar, the rest in its sheet. */
export const Dock: Story = {
	args: {
		dock: {
			layout: ({ action, summary, panel }) => (
				<div className="grid gap-4">
					<div className="flex items-center justify-between gap-2">
						{summary}
						{action}
					</div>
					{panel}
				</div>
			),
			onRunStart: fn(),
		},
	},
	argTypes: { dock: { control: false } },
};
