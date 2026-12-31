import { enchantPresetPool } from '@features/enchant-presets/model/enchant_presets';
import { BulkSettings, BulkStatConstraint, type PrecisionMetric } from '@generated/proto/api';
import type { DatabaseFilters, UIItem } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import type { Database } from '@sim/proto/database';
import { type BulkDropsStored, bulkState, patchBulkState, storeBulkDropsSettings } from '@sim/settings/bulk_settings';
import type { BulkDropsItemOrder, BulkDropsOrder, BulkDropsView, BulkSlice } from '@sim/state/sim_store';
import { memoLast } from '@sim/utils/misc';
import { ROUND_DEFAULT_TARGET_ERROR_PCT } from '@sim/wasm/rounds_constants_auto_gen';

import {
	dropsDungeonIlvls,
	dropsFactionItems,
	type DropsItemContext,
	dropsItemContext,
	type DropsItemList,
	dropsItemList,
	dropsLevelItems,
	dropsPhaseItems,
	dropsSelectedItemSpecs,
	dropsUsableItems,
} from './items';
import { dropsItemSourceKeys, type DropsNames, dropsNamesOf, type DropsSourceNode, dropsSourceTree } from './sources';

const patchDropsSettings = (player: Player<any>, patch: Partial<BulkDropsStored>, bumps: ReadonlyArray<keyof BulkSlice['v']> = []) => {
	patchBulkState(player, patch, bumps);
	storeBulkDropsSettings(player, bulkState(player));
};

export const setDropsSources = (player: Player<any>, keys: readonly string[]) => patchDropsSettings(player, { dropsSources: [...keys].sort() }, ['settings']);

export const setDropsExcluded = (player: Player<any>, ids: readonly number[]) =>
	patchDropsSettings(player, { dropsExcluded: [...new Set(ids)].sort((a, b) => a - b) }, ['settings']);

export const setDropsItemsSelected = (player: Player<any>, ids: readonly number[], selected: boolean) => {
	const { dropsExcluded } = bulkState(player);
	const changed = new Set(ids);
	setDropsExcluded(player, selected ? dropsExcluded.filter(id => !changed.has(id)) : [...dropsExcluded, ...ids]);
};

export const setDropsView = (player: Player<any>, view: BulkDropsView) => patchDropsSettings(player, { dropsView: view });

export const setDropsOrder = (player: Player<any>, order: BulkDropsOrder) => patchDropsSettings(player, { dropsOrder: order });

export const setDropsItemOrder = (player: Player<any>, order: BulkDropsItemOrder) => patchDropsSettings(player, { dropsItemOrder: order });

export const setDropsHideDowngrades = (player: Player<any>, on: boolean) => patchDropsSettings(player, { dropsHideDowngrades: on });

// No bump: the setting adds a request after the run and leaves the candidate count alone.
export const setDropsCombinedGain = (player: Player<any>, on: boolean) => patchDropsSettings(player, { dropsCombinedGain: on });

// A bump: the target is part of the request, so it moves which selected items the cache holds.
export const setDropsTarget = (player: Player<any>, target: number) => patchDropsSettings(player, { dropsTarget: target }, ['settings']);

export const dropsTargetErrorPct = (powerTools: boolean, slice: Pick<BulkSlice, 'dropsTarget'>): number =>
	powerTools ? slice.dropsTarget : ROUND_DEFAULT_TARGET_ERROR_PCT;

// A bump: the metric is part of the request, so it moves which selected items the cache holds.
export const setDropsMetric = (player: Player<any>, metric: PrecisionMetric) => patchDropsSettings(player, { dropsMetric: metric }, ['settings']);

// No bump: the filters only change what the items dialog shows.
export const setDropsFilters = (player: Player<any>, filters: DatabaseFilters) => patchDropsSettings(player, { dropsFilters: filters });

export interface DropsSetupData {
	/** Built from the items the level cutoff, the phase, the player's side and the class let through, so a source with none is absent. */
	tree: DropsSourceNode[];
	list: DropsItemList;
	names: DropsNames;
}

interface DropsSourceLayer {
	items: UIItem[];
	sourceKeys: ReadonlyMap<UIItem, readonly string[]>;
	tree: DropsSourceNode[];
	names: DropsNames;
}

const levelLayer = memoLast<{ items: UIItem[]; byId: ReadonlyMap<number, UIItem> }>();
const sourceLayer = memoLast<DropsSourceLayer>();

// The level cutoff reads only the database, so a dungeon keeps its level whatever the class, phase or filters. The item
// count is part of the key because loading the leftover database adds items to the same `Database`.
const dropsLevelLayer = (db: Database, all: UIItem[]) =>
	levelLayer([db, all.length], () => {
		const items = dropsLevelItems(all, dropsDungeonIlvls(all, db));
		return { items, byId: new Map(items.map(item => [item.id, item])) };
	});

/**
 * An item with only the sources the level cutoff keeps, so a run's results name no source the Sources tree hides. An
 * item the cutoff leaves out entirely, such as a worn one, is given as the database holds it.
 */
export const dropsLevelItemById =
	(db: Database) =>
	(id: number): UIItem | undefined =>
		dropsLevelLayer(db, db.getAllItems()).byId.get(id) ?? db.getItemById(id);

// The part of the setup that only the database, the phase, the side and the class decide. The item count is part of the
// key for the same reason as in `dropsLevelLayer`.
const dropsSourceLayer = (db: Database, context: DropsItemContext): DropsSourceLayer => {
	const all = db.getAllItems();
	const { playerSpec, phase, faction } = context;
	return sourceLayer([db, all.length, phase, faction, playerSpec], () => {
		const names = dropsNamesOf(db);
		const items = dropsUsableItems(dropsFactionItems(dropsPhaseItems(dropsLevelLayer(db, all).items, phase), faction), playerSpec, db);
		const sourceKeys = new Map(items.map(item => [item, dropsItemSourceKeys(item, names)]));
		return { items, sourceKeys, tree: dropsSourceTree(items, names), names };
	});
};

/**
 * The one read of the database, the live gear, the phase and the Drops selection that the Setup pane and the request both
 * use. The list picks each random suffix on every read, outside the cached layers, so it follows the EP weights.
 */
export const dropsSetupFor = (player: Player<any>): DropsSetupData => {
	const context = dropsItemContext(player);
	const { dropsSources, dropsExcluded } = bulkState(player);
	const { items, sourceKeys, tree, names } = dropsSourceLayer(player.sim.db, context);
	const list = dropsItemList(items, new Set(dropsSources), new Set(dropsExcluded), context, item => sourceKeys.get(item)!);
	return { tree, list, names };
};

// One new item per candidate, sent with the enchant presets Gear mode has ticked and none of its frozen slots, under the batch's stat constraints. The server
// knows only the items a request ships, so every selected item goes in `items`, a random-suffix one with its best suffix.
export const dropsRequestSettings = (player: Player<any>): BulkSettings =>
	BulkSettings.create({
		items: dropsSelectedItemSpecs(dropsSetupFor(player).list),
		singleChange: true,
		enchants: enchantPresetPool(player),
		statConstraints: bulkState(player).statConstraints.map(constraint => BulkStatConstraint.clone(constraint)),
	});
