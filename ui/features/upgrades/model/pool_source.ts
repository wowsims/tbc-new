import { ItemQuality, ItemType, type Spec } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import { MISSING_ITEM_EFFECTS } from '@sim/constants/missing_effects_auto_gen';
import { canEquipItem } from '@sim/proto/items';
import type { IndividualSimHost } from '@sim/sim_host';

import { type ExchangeIndex, indexExchange, itemSourcesFromDb, type TierExchange } from '../utils/item_sources';
import tierExchange from './data/tier-exchange.json';
import { isKaelTempLegendary } from './engine/kael-temp';
import type { ItemSlot, ItemSource, PoolEntry } from './engine/pool';

export type PresetGearSet = { name: string; phase?: number; group?: string; itemIds: readonly number[] };

const MIN_QUALITY = ItemQuality.ItemQualityEpic;
const MIN_ILVL = 100;

const SLOT_BY_ITEM_TYPE: Partial<Record<ItemType, ItemSlot>> = {
	[ItemType.ItemTypeHead]: 'head',
	[ItemType.ItemTypeNeck]: 'neck',
	[ItemType.ItemTypeShoulder]: 'shoulder',
	[ItemType.ItemTypeBack]: 'back',
	[ItemType.ItemTypeChest]: 'chest',
	[ItemType.ItemTypeWrist]: 'wrist',
	[ItemType.ItemTypeHands]: 'hands',
	[ItemType.ItemTypeWaist]: 'waist',
	[ItemType.ItemTypeLegs]: 'legs',
	[ItemType.ItemTypeFeet]: 'feet',
	[ItemType.ItemTypeFinger]: 'finger',
	[ItemType.ItemTypeTrinket]: 'trinket',
	[ItemType.ItemTypeWeapon]: 'weapon',
	[ItemType.ItemTypeRanged]: 'ranged',
};

export const poolSlotOf = (item: Pick<UIItem, 'type'>): ItemSlot | undefined => SLOT_BY_ITEM_TYPE[item.type];

const knownPhase = (item: Pick<UIItem, 'phase'>): number | undefined => item.phase || undefined;

const phaseOrInfinity = (item: Pick<UIItem, 'phase'>): number => knownPhase(item) ?? Infinity;

export const ilvlOf = (item: Pick<UIItem, 'scalingOptions' | 'ilvl'>): number => item.scalingOptions[0]?.ilvl ?? item.ilvl;

export const hasEffectRecord = (item: Pick<UIItem, 'id' | 'itemEffects'>, missingIds: ReadonlySet<number>): boolean =>
	item.itemEffects.length > 0 && !missingIds.has(item.id);

export function presetPhase(preset: Pick<PresetGearSet, 'phase' | 'itemIds'>, itemPhaseOf: (id: number) => number | undefined): number | undefined {
	if (preset.phase !== undefined) return preset.phase;
	const phases = preset.itemIds.map(itemPhaseOf).filter((p): p is number => p !== undefined);
	return phases.length > 0 ? Math.max(...phases) : undefined;
}

export function bisGearSetsFor(
	presets: readonly PresetGearSet[],
	maxPhase: number,
	itemPhaseOf: (id: number) => number | undefined,
): { phase: number; gearSets: PresetGearSet[] } | undefined {
	const phased = presets
		.map(p => ({ preset: p, phase: presetPhase(p, itemPhaseOf) }))
		.filter((p): p is { preset: PresetGearSet; phase: number } => p.phase !== undefined && p.phase <= maxPhase);
	if (phased.length === 0) return undefined;
	const phase = Math.max(...phased.map(p => p.phase));
	return { phase, gearSets: phased.filter(p => p.phase === phase).map(p => p.preset) };
}

export function selectPool(
	items: readonly UIItem[],
	canEquip: (item: UIItem) => boolean,
	presets: readonly PresetGearSet[],
	missingIds: ReadonlySet<number>,
	maxPhase: number,
	sourcesFor: (item: UIItem) => ItemSource[] = () => [{ kind: 'unknown' }],
	wornIds: ReadonlySet<number> = new Set(),
): PoolEntry[] {
	const byId = new Map(items.map(item => [item.id, item]));
	const itemPhaseOf = (id: number): number | undefined => {
		const item = byId.get(id);
		return item === undefined ? undefined : knownPhase(item);
	};
	const presetIds = new Set(presets.filter(p => (presetPhase(p, itemPhaseOf) ?? Infinity) <= maxPhase).flatMap(p => p.itemIds));
	const meetsMinimum = (item: UIItem) =>
		phaseOrInfinity(item) <= maxPhase && item.quality >= MIN_QUALITY && (ilvlOf(item) >= MIN_ILVL || hasEffectRecord(item, missingIds));

	const bis = bisGearSetsFor(presets, maxPhase, itemPhaseOf);
	const gearSetNamesHolding = (sets: readonly PresetGearSet[], id: number) => sets.filter(s => s.itemIds.includes(id)).map(s => s.name);

	const pool: PoolEntry[] = [];
	for (const item of items) {
		const slot = poolSlotOf(item);
		if (slot === undefined || isKaelTempLegendary(item.id) || missingIds.has(item.id) || !canEquip(item)) continue;
		if (!meetsMinimum(item) && !presetIds.has(item.id)) continue;
		const bisSets = bis ? gearSetNamesHolding(bis.gearSets, item.id) : [];
		const curatedSets = gearSetNamesHolding(presets, item.id);
		const sources = sourcesFor(item);
		pool.push({
			itemId: item.id,
			name: item.name,
			slot,
			phase: item.phase,
			source: sources[0] ?? { kind: 'unknown' },
			sources,
			...(bisSets.length > 0 ? { bisTags: ['BiS' as const], bisSets } : {}),
			...(curatedSets.length > 0 ? { curatedSets } : {}),
		});
	}
	return offerTwinsOnce(pool, byId, wornIds);
}

const sameButId = (a: UIItem, b: UIItem): boolean => UIItem.equals(a, { ...b, id: a.id });

function groupTwins<T>(entries: readonly T[], itemOf: (entry: T) => UIItem): T[][] {
	const groups: T[][] = [];
	const groupsByName = new Map<string, T[][]>();
	for (const entry of entries) {
		const item = itemOf(entry);
		const sameName = groupsByName.get(item.name) ?? [];
		groupsByName.set(item.name, sameName);
		const twins = sameName.find(group => sameButId(itemOf(group[0]!), item));
		if (twins) twins.push(entry);
		else {
			const group = [entry];
			sameName.push(group);
			groups.push(group);
		}
	}
	return groups;
}

function offerTwinsOnce(pool: readonly PoolEntry[], byId: ReadonlyMap<number, UIItem>, wornIds: ReadonlySet<number>): PoolEntry[] {
	const groups = groupTwins(pool, entry => byId.get(entry.itemId)!);
	return groups.map(group => (group.length === 1 ? group[0]! : mergeTwins(group, wornIds)));
}

export function twinIdsOf(items: readonly UIItem[]): ReadonlyMap<number, readonly number[]> {
	const twins = new Map<number, readonly number[]>();
	for (const group of groupTwins(items, item => item)) {
		if (group.length < 2) continue;
		const ids = group.map(item => item.id);
		for (const id of ids) twins.set(id, ids);
	}
	return twins;
}

function mergeTwins(group: readonly PoolEntry[], wornIds: ReadonlySet<number>): PoolEntry {
	const lowest = group.reduce((a, b) => (b.itemId < a.itemId ? b : a));
	const kept = group.find(e => wornIds.has(e.itemId)) ?? group.find(e => (e.curatedSets?.length ?? 0) > 0) ?? lowest;
	const union = (sets: (e: PoolEntry) => string[] | undefined) => [...new Set(group.flatMap(e => sets(e) ?? []))];
	const { bisTags: _bisTags, bisSets: _bisSets, curatedSets: _curatedSets, ...rest } = kept;
	const bisSets = union(e => e.bisSets);
	const curatedSets = union(e => e.curatedSets);
	return {
		...rest,
		...(bisSets.length > 0 ? { bisTags: ['BiS' as const], bisSets } : {}),
		...(curatedSets.length > 0 ? { curatedSets } : {}),
	};
}

let missingIdsCache: ReadonlySet<number> | undefined;
const missingIds = (): ReadonlySet<number> => (missingIdsCache ??= new Set(MISSING_ITEM_EFFECTS.keys()));

let exchangeCache: ExchangeIndex | undefined;
const exchange = () => (exchangeCache ??= indexExchange(tierExchange as TierExchange));

export const presetGearSetOf = ({
	name,
	phase,
	group,
	gear,
}: {
	name: string;
	phase?: number;
	group?: string;
	gear: { items: readonly { id: number }[] };
}): PresetGearSet => ({
	name,
	...(phase !== undefined ? { phase } : {}),
	...(group !== undefined ? { group } : {}),
	itemIds: [...new Set(gear.items.map(i => i.id).filter(id => id > 0))],
});

export type PoolHost = Pick<IndividualSimHost<Spec>, 'player' | 'sim'>;

export const itemPhaseLookup =
	(host: PoolHost) =>
	(id: number): number | undefined => {
		const item = host.sim.db?.getItemById(id);
		return item === undefined ? undefined : knownPhase(item);
	};

export function buildPool(host: PoolHost, presets: readonly PresetGearSet[], maxPhase: number): PoolEntry[] {
	const db = host.sim.db;
	if (!db) return [];
	const playerSpec = host.player.getPlayerSpec();
	const wornIds = new Set(
		host.player
			.getGear()
			.getEquippedItems()
			.flatMap(eq => (eq ? [eq.id] : [])),
	);
	return selectPool(
		db.getAllItems(),
		item => canEquipItem(item, playerSpec, undefined),
		presets,
		missingIds(),
		maxPhase,
		item => itemSourcesFromDb(item, db, exchange()),
		wornIds,
	);
}
