import { moveItem } from '@features/inputs/list_ids';
import { groupRecord, mergeSettings, SETTINGS_GROUPS, type SettingsGroup } from '@features/settings/model/settings_groups';
import type { APLRotation } from '@generated/proto/apl';
import {
	type BulkBuildBundle,
	BulkBuildBundles,
	BulkGearSetRef,
	BulkRotationRef,
	BulkSettingsRef,
	BulkTalentRef,
	type SavedSettings,
} from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { BulkPlayerSettingsSetup, BulkRotationSetup, BulkTalentSetup } from '@sim/bulk/types';
import type { Player } from '@sim/player/player';
import type { Gear } from '@sim/proto/gear';
import { withLiveSpecOptions } from '@sim/proto/spec_functions';
import type { Stats } from '@sim/proto/stats';
import { bulkState, patchBulkState, storeBulkBundles } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';

import { type BulkGearSetEntry, bulkGearSetName, type BulkGearSetPick, pickableBulkGearSets } from './gear_sets';
import { bonusStatsKey, builtGearKey } from './gear_setups';
import { type BulkRotationEntry, pickableBulkRotations, rotationKey, rotationLabel } from './rotations';
import { findByRef, refName, sameRef, type SavedRef } from './saved_refs';
import { type BulkSettingsEntry, pickableBulkSettings, settingsContentKey, settingsLabel, settingsPartsLabel } from './settings_entries';
import { type BulkTalentEntry, pickableBulkTalents, talentsLabel } from './talents';

export interface BulkPart {
	isCurrent: boolean;
	name: string;
}

export const CURRENT_REF: SavedRef = { name: '', preset: false };

export interface BulkBundleParts {
	gearSets: readonly BulkGearSetEntry[];
	/** The gear presets whose `enableWhen` is false now, and the gear sets the database cannot dress. */
	unavailableGearSets: readonly SavedRef[];
	talents: readonly BulkTalentEntry[];
	rotations: readonly BulkRotationEntry[];
	character: readonly BulkSettingsEntry[];
	consumables: readonly BulkSettingsEntry[];
	buffs: readonly BulkSettingsEntry[];
}

export const pickableBulkBundleParts = (host: IndividualSimHost<any>): BulkBundleParts => ({
	...pickableBulkGearSets(host),
	talents: pickableBulkTalents(host),
	rotations: pickableBulkRotations(host),
	...groupRecord(group => pickableBulkSettings(host, group)),
});

export interface CurrentBundle {
	gear: Gear;
	bonusStats: Stats;
	talentsString: string;
	rotation: APLRotation;
	/** It is null until the sim is ready, and a current settings part then matches only another current one. */
	settings: SavedSettings | null;
}

export interface BulkBundleRun {
	/** The stored index, -1 for the Current bundle. */
	index: number;
	/** The name the user gave the bundle, empty for none and for the Current bundle. */
	name: string;
	/** Named '' for the current gear. */
	gearSet: BulkGearSetPick;
	talents: BulkTalentSetup;
	rotation: BulkRotationSetup;
	settings: BulkPlayerSettingsSetup;
	/** Equal for bundles with the same talents, rotation and three settings picks, by ref. */
	buildKey: string;
}

type BulkBundlePartLabels = Record<'gear' | 'talents' | 'rotation' | SettingsGroup, string>;

export type BundlePart = 'gearSet' | 'talents' | 'rotation' | SettingsGroup;

export const bundlePartLabel = (part: BundlePart): string => i18n.t(`bulk_tab.builds.parts.${part === 'gearSet' ? 'gear_set' : part}`);

export interface MissingPart {
	part: BundlePart;
	ref: SavedRef;
	/** An unavailable part is a gear preset the player cannot load now, and it is back once it can. */
	kind: 'missing' | 'unavailable';
}

export interface BundleRepair {
	part: BundlePart;
	from: SavedRef;
	to: SavedRef;
}

interface BulkBundleRow {
	/** In the stored list. */
	index: number;
	bundle: BulkBuildBundle;
	/** The bundle's name, or its parts' labels joined when it has none. */
	label: string;
	parts: BulkBundlePartLabels;
	checked: boolean;
	duplicateOf: string | null;
	/** The parts the bundle holds no entry for, empty when it resolves. */
	missing: readonly MissingPart[];
}

type SettingsPicks = Record<SettingsGroup, BulkSettingsEntry | null>;

const settingsResolve = (settings: Record<SettingsGroup, BulkSettingsEntry | null | undefined>): settings is SettingsPicks =>
	SETTINGS_GROUPS.every(group => settings[group] !== undefined);

// A bundle's six entries, null for a current part.
interface ResolvedBundle extends SettingsPicks {
	gearSet: BulkGearSetEntry | null;
	talents: BulkTalentEntry | null;
	rotation: BulkRotationEntry | null;
}

const CURRENT_PARTS: ResolvedBundle = { gearSet: null, talents: null, rotation: null, ...groupRecord(() => null) };

const CURRENT_PART: BulkPart = { isCurrent: true, name: '' };

// Null for a current part. Undefined when no entry holds the ref.
const partEntry = <E extends { ref: SavedRef }>(entries: readonly E[], ref: SavedRef | undefined): E | null | undefined =>
	!ref || ref.name === '' ? null : entries.find(entry => sameRef(entry.ref, ref));

// `resolved` is undefined when any part is missing, and `missing` then names each one. A gear preset in
// `unavailableGearSets` is unavailable, any other ref with no entry is missing. A missing part's label is its ref's name.
const resolveBundle = (
	parts: BulkBundleParts,
	bundle: BulkBuildBundle,
): { resolved: ResolvedBundle | undefined; missing: MissingPart[]; labels: BulkBundlePartLabels } => {
	// Matched among the loadable and the unavailable gear sets together, so a ref stored without a phase names a preset
	// only when no other phase holds one of its name and group, loadable or not.
	const gearRef = bundle.gearSet && findByRef([...parts.gearSets.map(entry => entry.ref), ...parts.unavailableGearSets], bundle.gearSet, ref => ref);
	const gearSet = !bundle.gearSet || bundle.gearSet.name === '' ? null : parts.gearSets.find(entry => entry.ref === gearRef);
	const talents = partEntry(parts.talents, bundle.talents);
	const rotation = partEntry(parts.rotations, bundle.rotation);
	const settings = groupRecord(group => partEntry(parts[group], bundle[group]));
	const missing: MissingPart[] = [];
	if (gearSet === undefined) {
		const ref = bundle.gearSet!;
		missing.push({ part: 'gearSet', ref, kind: gearRef ? 'unavailable' : 'missing' });
	}
	if (talents === undefined) missing.push({ part: 'talents', ref: bundle.talents!, kind: 'missing' });
	if (rotation === undefined) missing.push({ part: 'rotation', ref: bundle.rotation!, kind: 'missing' });
	for (const group of SETTINGS_GROUPS) if (settings[group] === undefined) missing.push({ part: group, ref: bundle[group]!, kind: 'missing' });
	const labels: BulkBundlePartLabels = {
		gear: gearSet === undefined ? refName(bundle.gearSet!) : gearPartLabel(gearSet),
		talents: talents === undefined ? refName(bundle.talents!) : talentsLabel(part(talents)),
		rotation: rotation === undefined ? refName(bundle.rotation!) : rotationLabel(part(rotation)),
		...groupRecord(group => {
			const entry = settings[group];
			return entry === undefined ? refName(bundle[group]!) : settingsLabel(part(entry));
		}),
	};
	if (gearSet === undefined || talents === undefined || rotation === undefined || !settingsResolve(settings)) return { resolved: undefined, missing, labels };
	return { resolved: { gearSet, talents, rotation, ...settings }, missing, labels };
};

const gearSetLabel = ({ isCurrent, name }: BulkPart): string => (isCurrent ? i18n.t('bulk_tab.results.current_gear') : name);

/** The label of a bundle with no name. */
export const bundleLabel = ({ gear, talents, rotation, ...settings }: BulkBundlePartLabels): string =>
	[gear, talents, rotation, settingsPartsLabel(settings)].join(' · ');

const part = (entry: { name: string } | null): BulkPart => (entry === null ? CURRENT_PART : { isCurrent: false, name: entry.name });

const gearPartLabel = (gearSet: BulkGearSetEntry | null): string =>
	gearSetLabel(gearSet === null ? CURRENT_PART : { isCurrent: false, name: bulkGearSetName(gearSet) });

const options = <E extends { ref: SavedRef; name: string }>(
	entries: readonly E[],
	currentLabel: string,
	name: (entry: E) => string = entry => entry.name,
): Array<{ ref: SavedRef; label: string }> => [{ ref: CURRENT_REF, label: currentLabel }, ...entries.map(entry => ({ ref: entry.ref, label: name(entry) }))];

export const bundleOptions = (
	parts: BulkBundleParts,
): Record<'gearSets' | 'talents' | 'rotations' | SettingsGroup, Array<{ ref: SavedRef; label: string }>> => ({
	gearSets: options(parts.gearSets, gearSetLabel(CURRENT_PART), bulkGearSetName),
	talents: options(parts.talents, talentsLabel(CURRENT_PART)),
	rotations: options(parts.rotations, rotationLabel(CURRENT_PART)),
	...groupRecord(group => options(parts[group], settingsLabel(CURRENT_PART))),
});

const settingsAreCurrent = (picks: SettingsPicks): boolean => SETTINGS_GROUPS.every(group => picks[group] === null);

// The live settings with each picked group laid over them, and the live object itself when no group is picked.
const pickedSettings = (live: SavedSettings, picks: SettingsPicks): SavedSettings =>
	settingsAreCurrent(picks)
		? live
		: mergeSettings(
				live,
				groupRecord(group => picks[group]?.settings),
			);

// The settings as the bundle sends them, with the live spec options when the Character entry holds none. Until the live
// settings are known, each picked part is compared by its own content, so a current part matches only another current one.
const sentSettingsKey = (live: SavedSettings | null, picks: SettingsPicks): string =>
	live
		? settingsContentKey(withLiveSpecOptions(pickedSettings(live, picks), live))
		: JSON.stringify(SETTINGS_GROUPS.map(group => (picks[group] ? settingsContentKey(picks[group].settings) : '')));

// Equal for two bundles that sim the same, whatever their parts are named. The rotation is compared as picked, so the
// current rotation and a saved one holding the same list stay apart.
const contentKey = (current: CurrentBundle, resolved: ResolvedBundle): string => {
	const { gearSet, talents, rotation } = resolved;
	const gear = gearSet ?? current;
	return JSON.stringify([
		builtGearKey(gear.gear),
		bonusStatsKey(gear.bonusStats),
		talents?.talentsString ?? current.talentsString,
		rotationKey({ isCurrent: rotation === null, rotation: rotation?.rotation ?? current.rotation }),
		sentSettingsKey(current.settings, resolved),
	]);
};

interface FlaggedBundle {
	index: number;
	bundle: BulkBuildBundle;
	/** Undefined for a bundle with a part missing. */
	resolved: ResolvedBundle | undefined;
	label: string;
	parts: BulkBundlePartLabels;
	duplicateOf: string | null;
	missing: readonly MissingPart[];
}

// Every stored bundle, in stored order. A bundle with a part missing keeps its place and its checked state, is labelled
// by the missing names, and neither duplicates nor is duplicated. Each other one carries the label of the bundle it
// duplicates: the Current bundle while it is ticked, or an earlier checked one with the same content. A duplicate does
// not run, and its stored checked state is left as it is, so it is back once the other bundle changes.
const flaggedBundles = (current: CurrentBundle, parts: BulkBundleParts, bundles: readonly BulkBuildBundle[], currentChecked: boolean) => {
	const picked = new Map<string, string>(currentChecked ? [[contentKey(current, CURRENT_PARTS), i18n.t('bulk_tab.builds.bundles.current')]] : []);
	return bundles.flatMap((bundle, index): FlaggedBundle[] => {
		const { resolved, missing, labels } = resolveBundle(parts, bundle);
		const label = bundle.name || bundleLabel(labels);
		if (!resolved) return [{ index, bundle, resolved, label, parts: labels, duplicateOf: null, missing }];
		const content = contentKey(current, resolved);
		const duplicateOf = picked.get(content) ?? null;
		if (duplicateOf === null && bundle.checked) picked.set(content, label);
		return [{ index, bundle, resolved, label, parts: labels, duplicateOf, missing }];
	});
};

export const bulkBundleList = (current: CurrentBundle, parts: BulkBundleParts, bundles: readonly BulkBuildBundle[], currentChecked: boolean): BulkBundleRow[] =>
	flaggedBundles(current, parts, bundles, currentChecked).map(({ index, bundle, label, parts: partLabels, duplicateOf, missing }) => ({
		index,
		bundle,
		label,
		parts: partLabels,
		checked: bundle.checked,
		duplicateOf,
		missing,
	}));

const refKey = (entry: { ref: SavedRef } | null) => (entry === null ? [CURRENT_REF.name, CURRENT_REF.preset] : [entry.ref.name, entry.ref.preset]);

const bundleRun = (current: CurrentBundle, index: number, name: string, { gearSet, talents, rotation, ...settings }: ResolvedBundle): BulkBundleRun => ({
	index,
	name,
	gearSet:
		gearSet === null
			? { name: '', gear: current.gear, bonusStats: current.bonusStats }
			: { name: bulkGearSetName(gearSet), gear: gearSet.gear, bonusStats: gearSet.bonusStats },
	talents:
		talents === null
			? { name: '', talentsString: current.talentsString, isCurrent: true }
			: { name: talents.name, talentsString: talents.talentsString, isCurrent: false },
	rotation:
		rotation === null ? { name: '', isCurrent: true, rotation: current.rotation } : { name: rotation.name, isCurrent: false, rotation: rotation.rotation },
	settings: settingsAreCurrent(settings)
		? { name: '', isCurrent: true, settings: null }
		: {
				name: settingsPartsLabel(groupRecord(group => settingsLabel(part(settings[group])))),
				isCurrent: false,
				settings: current.settings && pickedSettings(current.settings, settings),
			},
	buildKey: JSON.stringify([talents, rotation, ...SETTINGS_GROUPS.map(group => settings[group])].map(refKey)),
});

// The Current bundle runs first while it is ticked, then every checked bundle with no part missing that duplicates none,
// in list order.
export const bulkBundleRuns = (
	current: CurrentBundle,
	parts: BulkBundleParts,
	bundles: readonly BulkBuildBundle[],
	currentChecked: boolean,
): BulkBundleRun[] => [
	...(currentChecked ? [bundleRun(current, -1, '', CURRENT_PARTS)] : []),
	...flaggedBundles(current, parts, bundles, currentChecked).flatMap(({ index, bundle, resolved, duplicateOf }) =>
		resolved && bundle.checked && duplicateOf === null ? [bundleRun(current, index, bundle.name, resolved)] : [],
	),
];

// The labels a bundle's name may not take: the Current bundle's, every other row's, and every other stored bundle's
// name. `index` is the bundle being edited, null for a new one.
export const takenBundleLabels = (rows: readonly BulkBundleRow[], bundles: readonly BulkBuildBundle[], index: number | null): string[] => [
	i18n.t('bulk_tab.builds.bundles.current'),
	...rows.flatMap(row => (row.index === index ? [] : [row.label])),
	...bundles.flatMap((bundle, i) => (i === index || !bundle.name ? [] : [bundle.name])),
];

// Matches trimmed and whatever the case. An empty name takes no label.
export const bundleNameTaken = (name: string, taken: readonly string[]): boolean => {
	const trimmed = name.trim().toLocaleLowerCase();
	return trimmed !== '' && taken.some(label => label.toLocaleLowerCase() === trimmed);
};

// No `settings` bump: the bundles change neither the Gear mode's combination count nor the stored BulkSettings.
const setBundles = (player: Player<any>, bundles: BulkBuildBundle[], currentBundleChecked = bulkState(player).currentBundleChecked) => {
	patchBulkState(player, { bundles, currentBundleChecked });
	storeBulkBundles(player, BulkBuildBundles.create({ bundles, currentUnchecked: !currentBundleChecked }));
};

export const addBulkBundle = (player: Player<any>, bundle: BulkBuildBundle) => setBundles(player, [...bulkState(player).bundles, { ...bundle, checked: true }]);

export const replaceBulkBundle = (player: Player<any>, index: number, bundle: BulkBuildBundle) =>
	setBundles(
		player,
		bulkState(player).bundles.map((stored, i) => (i === index ? { ...bundle, checked: stored.checked } : stored)),
	);

export const moveBulkBundle = (player: Player<any>, from: number, to: number) => setBundles(player, moveItem([...bulkState(player).bundles], from, to));

export const removeBulkBundle = (player: Player<any>, index: number) =>
	setBundles(
		player,
		bulkState(player).bundles.filter((_, i) => i !== index),
	);

export const setBulkBundleChecked = (player: Player<any>, index: number, checked: boolean) =>
	setBundles(
		player,
		bulkState(player).bundles.map((stored, i) => (i === index ? { ...stored, checked } : stored)),
	);

export const setBulkCurrentBundleChecked = (player: Player<any>, checked: boolean) => setBundles(player, [...bulkState(player).bundles], checked);

const settingsRef = ({ name, preset }: SavedRef) => BulkSettingsRef.create({ name, preset });

const storedRef = {
	gearSet: ({ name, preset, group, phase }: SavedRef) => BulkGearSetRef.create({ name, preset, group: group ?? '', phase: phase ?? 0 }),
	talents: ({ name, preset }: SavedRef) => BulkTalentRef.create({ name, preset }),
	rotation: ({ name, preset }: SavedRef) => BulkRotationRef.create({ name, preset }),
	...groupRecord(() => settingsRef),
};

export const bundleRefs = (picks: Record<BundlePart, SavedRef>): Pick<BulkBuildBundle, BundlePart> => ({
	gearSet: storedRef.gearSet(picks.gearSet),
	talents: storedRef.talents(picks.talents),
	rotation: storedRef.rotation(picks.rotation),
	...groupRecord(group => settingsRef(picks[group])),
});

// Each repair replaces the ref in every stored bundle holding `from` in that part, and the bundle keeps its name and
// checked state. It writes only when a bundle changes.
export const repairBulkBundles = (player: Player<any>, repairs: readonly BundleRepair[]): void => {
	const { bundles } = bulkState(player);
	let changed = false;
	const repaired = bundles.map(bundle => {
		let next = bundle;
		for (const { part, from, to } of repairs) {
			if (!next[part] || !sameRef(next[part], from)) continue;
			next = { ...next, [part]: storedRef[part](to) };
		}
		changed ||= next !== bundle;
		return next;
	});
	if (changed) setBundles(player, repaired);
};

/** The line under a bundle that holds a missing part. It is fixable while a part is missing, and muted when parts are only unavailable. */
export const bundleProblem = ({ missing }: { missing: readonly MissingPart[] }): { text: string; tone: 'danger' | 'muted'; fixable: boolean } | undefined => {
	const text = (kind: MissingPart['kind']) => {
		const parts = missing
			.filter(part => part.kind === kind)
			.map(part => i18n.t('bulk_tab.builds.bundles.missing_part', { part: bundlePartLabel(part.part), name: refName(part.ref) }))
			.join(', ');
		return i18n.t(`bulk_tab.builds.bundles.${kind}`, { parts });
	};
	const hasMissing = missing.some(part => part.kind === 'missing');
	const hasUnavailable = missing.some(part => part.kind === 'unavailable');
	if (hasMissing) return { text: [text('missing'), ...(hasUnavailable ? [text('unavailable')] : [])].join('. '), tone: 'danger', fixable: true };
	return hasUnavailable ? { text: text('unavailable'), tone: 'muted', fixable: false } : undefined;
};

/** How many other rows miss the same part ref, each one a repair fixes too. */
export const countMissing = (rows: readonly BulkBundleRow[], part: BundlePart, ref: SavedRef, exceptIndex: number | null): number =>
	rows.filter(
		row => row.index !== exceptIndex && row.missing.some(missing => missing.kind === 'missing' && missing.part === part && sameRef(missing.ref, ref)),
	).length;
