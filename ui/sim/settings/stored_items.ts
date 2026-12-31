import { EquipmentSpec, ItemSpec } from '@generated/proto/common';

import type { PlayerSpec } from '../player/player_spec';
import type { Env } from '../state/env';
import { SETTINGS_STORAGE_SUFFIX } from '../state/persistence';
import { SAVED_CHARACTER_STORAGE_KEY, SAVED_GEAR_STORAGE_KEY, SAVED_SETTINGS_STORAGE_KEY, specStorageKey } from '../state/storage_keys';
import { BULK_SETTINGS_STORAGE_KEY } from './bulk_settings';

// The old settings list too: its entries go into the character list after this is read.
const KEYS_WITH_ITEMS = [SETTINGS_STORAGE_SUFFIX, SAVED_GEAR_STORAGE_KEY, SAVED_CHARACTER_STORAGE_KEY, SAVED_SETTINGS_STORAGE_KEY, BULK_SETTINGS_STORAGE_KEY];

const itemIds = (value: unknown): number[] => {
	if (value === null || typeof value !== 'object') return [];
	return Object.entries(value).flatMap(([key, child]) =>
		key === 'items' && Array.isArray(child) ? child.map(item => item?.id).filter(id => typeof id === 'number' && id !== 0) : itemIds(child),
	);
};

/** Every item `value` names, at any depth. Walks plain objects, so an entry the protos refuse does not hide the others. */
export const itemsNamedIn = (value: unknown): ItemSpec[] => itemIds(value).map(id => ItemSpec.create({ id }));

/**
 * Every item in the settings, saved sets and batch `spec` has stored. A lookup drops an item the database lacks,
 * and the autosave then stores the empty slot, so the leftovers they need load first.
 */
export const storedItems = (env: Env, spec: PlayerSpec<any>): EquipmentSpec => {
	const stored = KEYS_WITH_ITEMS.map(key => {
		try {
			return JSON.parse(env.storage.getItem(specStorageKey(spec, key)) ?? 'null');
		} catch {
			// Whoever loads it reports it.
			return null;
		}
	});
	return EquipmentSpec.create({ items: itemsNamedIn(stored) });
};
