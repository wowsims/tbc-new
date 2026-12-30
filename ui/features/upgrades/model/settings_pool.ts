import type { PagePreset } from './data/data';
import { isKaelTempLegendary } from './engine/kael-temp';
import { filterPoolByPhase, type ItemSource, offHandBlockedEntries, oneHandBlockedEntries, type PoolEntry } from './engine/pool';
import type { SpecId } from './engine/types';
import { zoneKeyOf, ZONELESS_SOURCE_KEYS } from './engine/view';
import type { RunSettings } from './run_state';
import { type SettingsState, toRunSettings } from './settings_state';

export type SourceOption = { key: string; count: number };

type GearItems = { items: readonly { id: number }[] };

export type GearSetOption = {
	key: string;
	name: string;
	label: string;
	phase?: number;
	group?: string;
	heading?: string;
	kind: 'preset' | 'saved';
	itemIds: readonly number[];
	twinIds?: readonly number[];
	inPoolCount: number;
};

const heldIds = (o: Pick<GearSetOption, 'itemIds' | 'twinIds'>): readonly number[] => (o.twinIds ? [...o.itemIds, ...o.twinIds] : o.itemIds);

const NO_TWINS: ReadonlyMap<number, readonly number[]> = new Map();

export type PoolFilter = {
	excludedSources: readonly string[];
	selectedGearSetItemIds: readonly number[];
	prune: boolean;
};

export type SourcedEntry = Pick<PoolEntry, 'source' | 'sources'>;

export const sourcesOf = (entry: SourcedEntry): readonly ItemSource[] => entry.sources ?? [entry.source];

export const zonelessSourceKey = (kind: string): string => ZONELESS_SOURCE_KEYS[kind] ?? kind;

export function sourceMatches(entry: SourcedEntry, key: string): boolean {
	const sources = sourcesOf(entry);
	if (sources.some(s => 'zone' in s && s.zone === key)) return true;
	return zoneKeyOf(entry) === key && !sources.some(s => 'zone' in s);
}

export function sourceKeysMatching(entry: SourcedEntry): string[] {
	const zones = sourcesOf(entry).flatMap(s => ('zone' in s ? [s.zone] : []));
	return zones.length > 0 ? [...new Set(zones)] : [zoneKeyOf(entry)];
}

const ZONELESS_KEYS = new Set(Object.values(ZONELESS_SOURCE_KEYS));

export const DEFAULT_OFF_SOURCE_KEYS: readonly string[] = [zonelessSourceKey('heroic')];

export function effectiveExcludedSources(
	stored: readonly string[],
	offered: readonly string[],
	defaultOff: readonly string[] = DEFAULT_OFF_SOURCE_KEYS,
): string[] {
	const off = defaultOff.filter(key => offered.includes(key));
	return [...stored.filter(key => !off.includes(key)), ...off.filter(key => !stored.includes(key))];
}

export function sourceKeysInPool(pool: readonly SourcedEntry[]): string[] {
	const keys = [...new Set([...pool.map(zoneKeyOf), ...pool.flatMap(sourceKeysMatching)])];
	return [...keys.filter(k => !ZONELESS_KEYS.has(k)), ...keys.filter(k => ZONELESS_KEYS.has(k))];
}

export function sourceOptions(pool: readonly SourcedEntry[]): { raids: SourceOption[]; other: SourceOption[] } {
	const options = sourceKeysInPool(pool).map(key => ({ key, count: pool.filter(e => sourceMatches(e, key)).length }));
	return { raids: options.filter(o => !ZONELESS_KEYS.has(o.key)), other: options.filter(o => ZONELESS_KEYS.has(o.key)) };
}

const itemIdsOf = (gear: GearItems | undefined): number[] => [...new Set((gear?.items ?? []).map(i => i.id).filter(id => id > 0))];

function presetLabel(name: string, phase: number | undefined): string {
	if (phase === undefined || new RegExp(`^p${phase}($|[^0-9])`, 'i').test(name)) return name;
	return `P${phase} - ${name}`;
}

const sharesPhaseAndName = (o: GearSetOption, options: readonly GearSetOption[]): boolean =>
	o.group !== undefined && options.some(other => other !== o && other.phase === o.phase && other.name === o.name);

export function gearSetOptions({
	presets,
	savedGearSets,
	pool,
	twins = NO_TWINS,
}: {
	presets: readonly PagePreset[];
	savedGearSets: readonly { name: string; gear?: GearItems }[];
	pool: readonly PoolEntry[];
	twins?: ReadonlyMap<number, readonly number[]>;
}): GearSetOption[] {
	const poolIds = new Set(pool.map(e => e.itemId));
	const countInPool = (itemIds: readonly number[]) => itemIds.filter(id => (twins.get(id) ?? [id]).some(t => poolIds.has(t))).length;
	const withTwinIds = (itemIds: readonly number[]) => {
		const same = [...new Set(itemIds.flatMap(id => twins.get(id) ?? []))].filter(id => !itemIds.includes(id));
		return same.length > 0 ? { itemIds, twinIds: same } : { itemIds };
	};
	const headed = new Set(presets.flatMap(p => (p.group ? [p.group] : []))).size > 1;
	const presetOptions = presets.map(({ name, phase, group, gear }): GearSetOption => {
		const itemIds = itemIdsOf(gear);
		return {
			key: `preset:${phase ?? ''}:${group ? `${group}/` : ''}${name}`,
			name,
			label: presetLabel(name, phase),
			phase,
			...(group ? { group } : {}),
			...(group && headed ? { heading: group } : {}),
			kind: 'preset',
			...withTwinIds(itemIds),
			inPoolCount: countInPool(itemIds),
		};
	});
	const fromPresets = presetOptions.map(o => (sharesPhaseAndName(o, presetOptions) ? { ...o, label: `${o.label} (${o.group})` } : o));
	const fromSaved = savedGearSets.map(({ name, gear }): GearSetOption => {
		const itemIds = itemIdsOf(gear);
		return { key: `saved:${name}`, name, label: name, kind: 'saved', ...withTwinIds(itemIds), inPoolCount: countInPool(itemIds) };
	});
	return [...fromPresets, ...fromSaved];
}

export function defaultGearSetKeys(options: readonly GearSetOption[], pool: readonly PoolEntry[], bisTagPhase: number | undefined): string[] {
	if (bisTagPhase === undefined) return [];
	const poolIds = new Set(pool.map(e => e.itemId));
	const bisIds = new Set(pool.filter(e => e.bisTags?.includes('BiS')).map(e => e.itemId));
	return options
		.filter(o => o.kind === 'preset' && o.phase === bisTagPhase)
		.filter(o => {
			const inPool = heldIds(o).filter(id => poolIds.has(id));
			return inPool.length > 0 && inPool.every(id => bisIds.has(id));
		})
		.map(o => o.key);
}

export function splitGearSetChips(
	options: readonly GearSetOption[],
	selectedKeys: readonly string[],
	maxPhase: number,
): { thisPhase: GearSetOption[]; otherPhases: GearSetOption[] } {
	const shown = (o: GearSetOption) => o.phase === undefined || o.phase === maxPhase || selectedKeys.includes(o.key);
	return { thisPhase: options.filter(shown), otherPhases: options.filter(o => !shown(o)) };
}

export const selectedGearSetItemIds = (options: readonly GearSetOption[], selectedKeys: readonly string[]): number[] => [
	...new Set(options.filter(o => selectedKeys.includes(o.key)).flatMap(heldIds)),
];

export function effectivePool(pool: readonly PoolEntry[], { excludedSources, selectedGearSetItemIds, prune }: PoolFilter): PoolEntry[] {
	const excluded = new Set(excludedSources);
	const ticked = sourceKeysInPool(pool).filter(key => !excluded.has(key));
	const inSets = new Set(selectedGearSetItemIds);
	return pool.filter(e => ticked.some(key => sourceMatches(e, key)) && (!prune || inSets.has(e.itemId)));
}

export type MainHandContext = { spec: SpecId | undefined; wornMainHandId: number | undefined };

export const eligibleCount = (pool: readonly PoolEntry[], maxPhase: number, { spec, wornMainHandId }: MainHandContext): number => {
	const phaseEligible = filterPoolByPhase(pool, maxPhase).filter(e => !isKaelTempLegendary(e.itemId));
	return (
		phaseEligible.length -
		offHandBlockedEntries(phaseEligible, spec, wornMainHandId).length -
		oneHandBlockedEntries(phaseEligible, spec, wornMainHandId).length
	);
};

export type RowBadge = { key: string; label: string };

export const withHeading = (label: string, heading: string): string => `${label} (${heading})`;

export function rowBadges(itemId: number, selectedGearSets: readonly GearSetOption[]): RowBadge[] {
	const holding = selectedGearSets.filter(o => heldIds(o).includes(itemId));
	return holding.map(o => {
		const shared = holding.some(other => other !== o && other.name === o.name && other.heading === o.heading);
		const label = shared && o.phase !== undefined ? `P${o.phase} ${o.name}` : o.name;
		if (o.heading !== undefined) return { key: o.key, label: withHeading(label, o.heading) };
		return { key: o.key, label: sharesPhaseAndName(o, holding) ? `${label} (${o.group})` : label };
	});
}

const NO_HEADINGS: readonly string[] = [];

export function bisHeadingIndex(options: readonly GearSetOption[], bisTagPhase: number | undefined): (itemId: number) => readonly string[] {
	const byItem = new Map<number, string[]>();
	if (bisTagPhase === undefined) return () => NO_HEADINGS;
	for (const o of options) {
		if (o.kind !== 'preset' || o.phase !== bisTagPhase || o.heading === undefined) continue;
		for (const itemId of heldIds(o)) {
			const headings = byItem.get(itemId) ?? [];
			if (!headings.includes(o.heading)) headings.push(o.heading);
			byItem.set(itemId, headings);
		}
	}
	return itemId => byItem.get(itemId) ?? NO_HEADINGS;
}

const NO_BADGES: readonly RowBadge[] = [];

export function rowBadgeIndex(selectedGearSets: readonly GearSetOption[]): (itemId: number) => readonly RowBadge[] {
	const byItem = new Map<number, readonly RowBadge[]>();
	for (const itemId of new Set(selectedGearSets.flatMap(heldIds))) byItem.set(itemId, rowBadges(itemId, selectedGearSets));
	return itemId => byItem.get(itemId) ?? NO_BADGES;
}

type SavedGearSetEntry = { name: string; gear?: GearItems };

export type SettingsOffer = {
	pool: readonly PoolEntry[];
	sources: { raids: SourceOption[]; other: SourceOption[] };
	sourceKeys: readonly string[];
	gearSetOptions: readonly GearSetOption[];
	defaultGearSetKeys: readonly string[];
};

export function settingsOffer({
	pool,
	presets,
	savedGearSets,
	bisTagPhase,
	twins,
}: {
	pool: readonly PoolEntry[];
	presets: readonly PagePreset[];
	savedGearSets: readonly SavedGearSetEntry[];
	bisTagPhase: number | undefined;
	twins?: ReadonlyMap<number, readonly number[]>;
}): SettingsOffer {
	const options = gearSetOptions({ presets, savedGearSets, pool, twins });
	return {
		pool,
		sources: sourceOptions(pool),
		sourceKeys: sourceKeysInPool(pool),
		gearSetOptions: options,
		defaultGearSetKeys: defaultGearSetKeys(options, pool, bisTagPhase),
	};
}

export type GearSetSelection = {
	selectedGearSets: readonly GearSetOption[];
	selectedKeys: readonly string[];
	selectedItemIds: readonly number[];
	chips: { thisPhase: GearSetOption[]; otherPhases: GearSetOption[] };
};

export function gearSetSelection(offer: SettingsOffer, selectedSetKeys: readonly string[], maxPhase: number): GearSetSelection {
	const selectedGearSets = offer.gearSetOptions.filter(o => selectedSetKeys.includes(o.key));
	const selectedKeys = selectedGearSets.map(o => o.key);
	return {
		selectedGearSets,
		selectedKeys,
		selectedItemIds: selectedGearSetItemIds(selectedGearSets, selectedKeys),
		chips: splitGearSetChips(offer.gearSetOptions, selectedKeys, maxPhase),
	};
}

export const runSettingsOf = (selection: GearSetSelection, state: SettingsState): RunSettings =>
	toRunSettings({ ...state, selectedSetKeys: selection.selectedKeys }, selection.selectedItemIds);

export const eligibleCountOf = (offer: SettingsOffer, filter: PoolFilter, maxPhase: number, mainHand: MainHandContext): number =>
	eligibleCount(effectivePool(offer.pool, filter), maxPhase, mainHand);
