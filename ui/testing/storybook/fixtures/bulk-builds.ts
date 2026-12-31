import type { BuildBundlesViewProps } from '@features/bulk/components/BuildBundles';
import type { BulkBundleDialogViewProps } from '@features/bulk/components/BulkBundleDialog';
import type { BulkBundleListProps } from '@features/bulk/components/BulkBundleList';
import type { BulkCheckRow } from '@features/bulk/components/BulkCheckList';
import type { EncounterListViewProps } from '@features/bulk/components/EncounterList';
import { bundleLabel, bundlePartLabel } from '@features/bulk/model/builds/bundles';
import type { SavedRef } from '@features/bulk/model/builds/saved_refs';
import { groupRecord } from '@features/settings/model/settings_groups';
import i18n from '@i18n/config';
import { fn } from 'storybook/test';

const ref = (name: string, preset = false, group?: string): SavedRef => ({ name, preset, group });

const CURRENT = ref('');

const checkRow = (name: string, summary: string, preset: boolean, checked: boolean, duplicate = false): BulkCheckRow => ({
	ref: ref(name, preset),
	name,
	summary,
	checked,
	duplicate,
});

export const encounterListProps = (overrides: Partial<EncounterListViewProps> = {}): EncounterListViewProps => ({
	current: { label: i18n.t('bulk_tab.settings.encounters.current'), summary: '3:00 ±5s · 1 target', checked: true, onCheckedChange: fn() },
	presets: [checkRow('Gruul', '5:00 ±5s · 1 target', true, true), checkRow('Three targets', '3:00 ±5s · 3 targets', true, false)],
	saved: [
		checkRow('Long fight', '8:00 ±10s · 1 target', false, true),
		{
			...checkRow('Gruul copy', '5:00 ±5s · 1 target', false, true),
			disabledReason: i18n.t('bulk_tab.settings.encounters.duplicate', { encounter: 'Gruul' }),
		},
	],
	onCheckedChange: fn(),
	...overrides,
});

/** A saved encounter stored ticked that sims what the current encounter does: disabled while the current one is ticked. */
export const sameAsCurrentEncounterRow = (currentChecked: boolean): BulkCheckRow => ({
	...checkRow('Three minutes', '3:00 ±5s · 1 target', false, true),
	disabledReason: currentChecked
		? i18n.t('bulk_tab.settings.encounters.duplicate', { encounter: i18n.t('bulk_tab.settings.encounters.current') })
		: undefined,
});

const FURY_BUNDLE = 'Pre-BiS (Fury) · Fury · Fury APL · Pre-BiS - Fury';

/** The third row holds a saved copy of the Fury APL, so it sims what the first does. */
export const DUPLICATE_BUNDLE = 'Pre-BiS (Fury) · Fury · My Fury APL · Pre-BiS - Fury';

/** The second row's name, which stands for its Arms parts. */
export const NAMED_BUNDLE = 'Arms raid';

/** The last row's name: it has the first row's parts, so it is the same as that one too. */
export const NAMED_DUPLICATE_BUNDLE = 'Fury again';

const FURY_PARTS = {
	gear: 'Pre-BiS (Fury)',
	talents: 'Fury',
	rotation: 'Fury APL',
	character: 'Pre-BiS - Fury',
	consumables: 'Pre-BiS - Fury',
	buffs: 'Pre-BiS - Fury',
};

/** The name of a bundle with a missing part, whose row offers Fix. */
export const BROKEN_BUNDLE = 'Orc Arms';
/** The name of a bundle whose part is only not available right now, so its row has no Fix. */
export const UNAVAILABLE_BUNDLE = 'Arms Sweeping';

/** The two problem rows of the Broken story. */
export const brokenBundleRows: BulkBundleListProps['rows'] = [
	{
		key: '10',
		label: BROKEN_BUNDLE,
		checked: true,
		problem: { text: 'Missing: Talents "Arms 31/20"', tone: 'danger', fixable: true },
	},
	{
		key: '11',
		label: UNAVAILABLE_BUNDLE,
		checked: true,
		problem: { text: 'Not available right now: Gear set "Pre-BiS (Prot)"', tone: 'muted' },
	},
];

export const bundleListProps = (overrides: Partial<BulkBundleListProps> = {}): BulkBundleListProps => ({
	current: { label: i18n.t('bulk_tab.builds.bundles.current'), checked: true, onCheckedChange: fn() },
	rows: [
		{ key: '0', label: FURY_BUNDLE, checked: true },
		{
			key: '1',
			label: NAMED_BUNDLE,
			checked: true,
			parts: {
				gear: 'Pre-BiS (Arms)',
				talents: 'Arms',
				rotation: 'Arms APL',
				character: 'Pre-BiS - Arms',
				consumables: i18n.t('bulk_tab.results.current_settings'),
				buffs: i18n.t('bulk_tab.results.current_settings'),
			},
		},
		{ key: '2', label: DUPLICATE_BUNDLE, checked: true, disabledReason: i18n.t('bulk_tab.builds.bundles.duplicate', { bundle: FURY_BUNDLE }) },
		{
			key: '3',
			label: NAMED_DUPLICATE_BUNDLE,
			checked: true,
			disabledReason: i18n.t('bulk_tab.builds.bundles.duplicate', { bundle: FURY_BUNDLE }),
			parts: FURY_PARTS,
		},
	],
	onCheckedChange: fn(),
	onEdit: fn(),
	onDelete: fn(),
	onMove: fn(),
	testIds: { list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' },
	...overrides,
});

const PICKER_OPTIONS: Record<BulkBundleDialogViewProps['pickers'][number]['id'], Array<{ value: SavedRef; label: string }>> = {
	gearSet: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_gear') },
		{ value: ref('Pre-BiS', true, 'Fury'), label: 'Pre-BiS (Fury)' },
		{ value: ref('Pre-BiS', true, 'Arms'), label: 'Pre-BiS (Arms)' },
		{ value: ref('My raid set'), label: 'My raid set' },
	],
	talents: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_talents') },
		{ value: ref('Fury', true), label: 'Fury' },
		{ value: ref('Arms', true), label: 'Arms' },
	],
	rotation: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_rotation') },
		{ value: ref('Fury APL', true), label: 'Fury APL' },
		{ value: ref('Arms APL', true), label: 'Arms APL' },
		{ value: ref('My Fury APL'), label: 'My Fury APL' },
	],
	character: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_settings') },
		{ value: ref('Pre-BiS - Fury', true), label: 'Pre-BiS - Fury' },
		{ value: ref('Pre-BiS - Arms', true), label: 'Pre-BiS - Arms' },
	],
	consumables: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_settings') },
		{ value: ref('Pre-BiS - Fury', true), label: 'Pre-BiS - Fury' },
		{ value: ref('Pre-BiS - Arms', true), label: 'Pre-BiS - Arms' },
		{ value: ref('Cheap farm'), label: 'Cheap farm' },
	],
	buffs: [
		{ value: CURRENT, label: i18n.t('bulk_tab.results.current_settings') },
		{ value: ref('Pre-BiS - Fury', true), label: 'Pre-BiS - Fury' },
		{ value: ref('Pre-BiS - Arms', true), label: 'Pre-BiS - Arms' },
		{ value: ref('Full raid'), label: 'Full raid' },
	],
};

/**
 * `picks` holds the index of each picker's option, Current (0) when left out; `taken` marks the name as another bundle's label.
 * `missing` makes the Talents pick one no option holds, shown by its placeholder. `replacedFor` picks Arms for it and ticks
 * the box for that many other bundles.
 */
export const bundleDialogProps = ({
	title = i18n.t('bulk_tab.builds.bundles.dialog_new'),
	picks = {},
	name = '',
	taken = false,
	missing = false,
	replacedFor = 0,
}: {
	title?: string;
	picks?: Partial<Record<keyof typeof PICKER_OPTIONS, number>>;
	name?: string;
	taken?: boolean;
	missing?: boolean;
	replacedFor?: number;
} = {}): BulkBundleDialogViewProps => {
	const pickers: BulkBundleDialogViewProps['pickers'][number][] = (Object.keys(PICKER_OPTIONS) as Array<keyof typeof PICKER_OPTIONS>).map(id => ({
		id,
		label: bundlePartLabel(id),
		options: PICKER_OPTIONS[id],
		value: PICKER_OPTIONS[id][picks[id] ?? 0].value,
		onChange: fn(),
	}));
	if (missing) {
		const talents = pickers.find(picker => picker.id === 'talents')!;
		const gone = ref('Arms 31/20');
		if (replacedFor > 0) {
			talents.value = PICKER_OPTIONS.talents[2].value;
			talents.replaceOthers = {
				label: i18n.t('bulk_tab.builds.bundles.replace_others', { count: replacedFor, name: gone.name }),
				checked: true,
				onChange: fn(),
			};
		} else {
			talents.value = gone;
			talents.missing = {
				placeholder: i18n.t('bulk_tab.builds.bundles.missing_pick', { name: gone.name }),
				invalid: true,
				help: i18n.t('bulk_tab.builds.bundles.missing_pick_help'),
			};
		}
	}
	const labelOf = (id: keyof typeof PICKER_OPTIONS) => {
		const picker = pickers.find(item => item.id === id)!;
		return picker.options.find(option => option.value === picker.value)?.label ?? picker.value.name;
	};
	return {
		open: true,
		onOpenChange: fn(),
		title,
		name: {
			value: name,
			placeholder: bundleLabel({
				gear: labelOf('gearSet'),
				talents: labelOf('talents'),
				rotation: labelOf('rotation'),
				...groupRecord(labelOf),
			}),
			taken,
			onChange: fn(),
		},
		pickers,
		canSave: !taken && !(missing && replacedFor === 0) && pickers.some(picker => picker.value !== CURRENT),
		onSave: fn(),
	};
};

export const buildBundlesProps = (overrides: Partial<BuildBundlesViewProps> = {}): BuildBundlesViewProps => ({
	list: bundleListProps(),
	onNew: fn(),
	dialog: null,
	enchantPicks: [checkRow('Agility cloak', '1 slot.', false, true), checkRow('Mongoose weapons', '2 slots.', false, false)],
	onEnchantPickCheckedChange: fn(),
	onNewEnchantPreset: fn(),
	enchantPresetDialog: null,
	...overrides,
});
