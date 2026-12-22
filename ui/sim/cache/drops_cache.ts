import { BulkSimRequest } from '@generated/proto/api';
import type { EquipmentSpec } from '@generated/proto/common';
import type { JsonValue } from '@protobuf-ts/runtime';
import { type IDBPDatabase, openDB } from 'idb';

import type { BulkBaselineGems } from '../bulk/types';
import { BUILD_INFO } from '../constants/build_info';
import { CURRENT_API_VERSION, LOCAL_STORAGE_PREFIX } from '../constants/other';
import { getGearKeyWithGems } from '../proto/items';
import { cacheRelevantReforgeRequest } from '../state/reforge_request';
import { omitDeep } from '../utils/collections';
import { hashString } from '../utils/misc';
import { deleteOldest } from './idb_lru';

const DROPS_CACHE_DB_NAME = `${LOCAL_STORAGE_PREFIX}_drops-cache`;
const DROPS_CACHE_DB_VERSION = 1;
const DROPS_CACHE_STORE = 'items';
const DROPS_CACHE_MAX_ENTRIES = 50_000;
const DROPS_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** One result row of a cached Drops item: the slots it changes on the baseline as sent, and its own numbers. */
export interface DropsCacheRow {
	/** Each changed slot and its `ItemSpec` as JSON. A gem solve can change gems in slots the item does not take. */
	slots: Array<[number, JsonValue]>;
	avg: number;
	stdev: number;
	n: number;
	sumSq: number;
	pairedErrorToBaseline?: number;
	pairedDiffToBaseline?: number;
}

/** One selected Drops item as a run left it. */
export interface DropsCacheEntry {
	/** Empty for an item with no valid place to go, and for a `skipped` one. */
	rows: DropsCacheRow[];
	/** The stat constraints dropped every gear set of the item. */
	skipped: boolean;
	/** The `dropsBaselineKey` of the run's baseline. The rows read right against that baseline alone. */
	baseline: string;
}

interface DropsCacheRecord extends DropsCacheEntry {
	lastAccessedAt: number;
}

type DropsCacheDb = {
	[DROPS_CACHE_STORE]: {
		key: string;
		value: DropsCacheRecord;
		indexes: { byLastAccessedAt: number };
	};
};

// A local dev flow (`vite serve`, or `vite build -m development` beside a rebuilt Go server) names the commit it started
// on, which a Go edit does not move, so only a production build that names its commit keeps the cache.
export const dropsCacheOn = (): boolean => import.meta.env.PROD && import.meta.env.MODE === 'production' && BUILD_INFO.commit !== '';

/** What a run's rows were measured against: its baseline gear, every gem included, and how it got those gems. */
export const dropsBaselineKey = (gear: EquipmentSpec, gems: BulkBaselineGems): string => `${gems}:${hashString(getGearKeyWithGems(gear))}`;

/**
 * The request as `Sim.makeBulkSimRequest` describes it, its ids, the player's database, its APL uuids and the selected
 * items left out, with the API version and the build. It holds the worn gear and the gem optimizer's settings but no solve,
 * so it moves with neither the gem cache's state nor the rows the Drops cache holds.
 */
export const dropsCacheKey = (request: BulkSimRequest): string => {
	const sent = BulkSimRequest.clone(request);
	sent.requestId = '';
	sent.baseRequest!.requestId = '';
	const player = sent.baseRequest!.raid!.parties[0].players[0];
	player.database = undefined;
	// The sim reads an APL value's uuid only to tie a validation message to it (ValidationMessageByUUID), so it moves no
	// result. The rotation editor mints one, with no notification, on a value that has none.
	if (player.rotation) player.rotation = omitDeep(player.rotation, ['uuid']);
	// The ranking leaves the Max unread (bulkRankingFinish), so it moves no result.
	if (sent.baseRequest!.simOptions!.precision) sent.baseRequest!.simOptions!.precision.maxIterationMultiplier = 0;
	if (sent.bulkSettings) sent.bulkSettings.items = [];
	if (sent.reforgeRequest) sent.reforgeRequest = cacheRelevantReforgeRequest(sent.reforgeRequest);
	return `api-v${CURRENT_API_VERSION}:${BUILD_INFO.commit}:${hashString(BulkSimRequest.toJsonString(sent))}`;
};

const openDropsCacheDb = (): Promise<IDBPDatabase<DropsCacheDb>> =>
	openDB<DropsCacheDb>(DROPS_CACHE_DB_NAME, DROPS_CACHE_DB_VERSION, {
		upgrade(db) {
			db.createObjectStore(DROPS_CACHE_STORE).createIndex('byLastAccessedAt', 'lastAccessedAt');
		},
	});

/** The entry under each key the cache holds, read and marked used in one transaction. Any failure reads as none held. */
export const readDropsCache = async (keys: readonly string[]): Promise<Map<string, DropsCacheEntry>> => {
	const found = new Map<string, DropsCacheEntry>();
	if (!keys.length) return found;
	let db: IDBPDatabase<DropsCacheDb> | null = null;
	try {
		db = await openDropsCacheDb();
		const tx = db.transaction(DROPS_CACHE_STORE, 'readwrite');
		const records = await Promise.all(keys.map(key => tx.store.get(key)));
		const now = Date.now();
		await Promise.all([...keys.flatMap((key, i) => (records[i] ? [tx.store.put({ ...records[i], lastAccessedAt: now }, key)] : [])), tx.done]);
		keys.forEach((key, i) => {
			if (records[i]) found.set(key, records[i]);
		});
	} catch (error) {
		console.warn('[Drops Cache] Failed to read cached Drops results.', error);
		found.clear();
	} finally {
		db?.close();
	}
	return found;
};

const pruneDropsCache = async (db: IDBPDatabase<DropsCacheDb>, now: number) => {
	const tx = db.transaction(DROPS_CACHE_STORE, 'readwrite');
	const index = tx.store.index('byLastAccessedAt');
	await deleteOldest(index, { olderThan: now - DROPS_CACHE_MAX_AGE_MS });
	await deleteOldest(index, { limit: (await tx.store.count()) - DROPS_CACHE_MAX_ENTRIES });
	await tx.done;
};

/** Stores each entry under its key. A failure stores nothing and is no error. */
export const writeDropsCache = async (entries: ReadonlyArray<{ key: string; entry: DropsCacheEntry }>): Promise<void> => {
	if (!entries.length) return;
	let db: IDBPDatabase<DropsCacheDb> | null = null;
	try {
		db = await openDropsCacheDb();
		const now = Date.now();
		await pruneDropsCache(db, now);
		const tx = db.transaction(DROPS_CACHE_STORE, 'readwrite');
		await Promise.all([...entries.map(({ key, entry }) => tx.store.put({ ...entry, lastAccessedAt: now }, key)), tx.done]);
	} catch (error) {
		console.warn('[Drops Cache] Failed to store Drops results.', error);
	} finally {
		db?.close();
	}
};
