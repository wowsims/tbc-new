import { EquipmentSpec } from '@generated/proto/common';

import type { PlayerSpec } from '../player/player_spec';
import type { Env } from '../state/env';
import { SETTINGS_STORAGE_SUFFIX } from '../state/persistence';
import { tryParseUrlLocation } from '../state/sim_links';
import { SAVED_GEAR_STORAGE_KEY, SAVED_SETTINGS_STORAGE_KEY, specStorageKey } from '../state/storage_keys';
import { BULK_SETTINGS_STORAGE_KEY } from './bulk_settings';

const KEYS_WITH_ITEMS = [SETTINGS_STORAGE_SUFFIX, SAVED_GEAR_STORAGE_KEY, SAVED_SETTINGS_STORAGE_KEY, BULK_SETTINGS_STORAGE_KEY];

// Walks plain objects rather than parsing protos, so an entry the protos refuse does not hide the others.
const itemIds = (value: unknown): number[] => {
	if (value === null || typeof value !== 'object') return [];
	return Object.entries(value).flatMap(([key, child]) =>
		key === 'items' && Array.isArray(child) ? child.map(item => item?.id).filter(id => typeof id === 'number' && id !== 0) : itemIds(child),
	);
};

const readOrNull = (read: () => unknown): unknown => {
	try {
		return read();
	} catch {
		// Whoever loads it reports it.
		return null;
	}
};

/**
 * Every item in the settings, saved sets and batch `spec` has stored, and in the page's link. A lookup drops an
 * item the database lacks, and the autosave then stores the empty slot, so the leftovers they need load first.
 */
export const storedItems = (env: Env, spec: PlayerSpec<any>): EquipmentSpec => {
	const stored = KEYS_WITH_ITEMS.map(key => readOrNull(() => JSON.parse(env.storage.getItem(specStorageKey(spec, key)) ?? 'null')));
	const linked = readOrNull(() => tryParseUrlLocation(env.location)?.settings);
	return EquipmentSpec.create({ items: [...stored, linked].flatMap(itemIds).map(id => ({ id })) });
};
