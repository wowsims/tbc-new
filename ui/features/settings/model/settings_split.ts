import type { BulkSettingsRef } from '@generated/proto/ui';
import { isJsonObject } from '@protobuf-ts/runtime';
import { convertStoredBulkBundles } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import type { Env } from '@sim/state/env';
import { SAVED_SETTINGS_SPLIT_STORAGE_KEY } from '@sim/state/storage_keys';
import { savedDataEntries } from '@ui-kit/hooks/useSavedData';

import { savedSettingsCodec } from './saved_settings_codec';
import { groupOf, presetsOfGroup, savedGroupStorageKey, SETTINGS_GROUPS, type SettingsGroup } from './settings_groups';

const readRecord = (storage: Env['storage'], key: string) => {
	try {
		const value = JSON.parse(storage.getItem(key) ?? '{}');
		return isJsonObject(value) ? value : {};
	} catch {
		return {};
	}
};

// False when storage refused the write.
const write = (storage: Env['storage'], key: string, value: string): boolean => {
	try {
		storage.setItem(key, value);
		return true;
	} catch {
		return false;
	}
};

/**
 * Fills the three saved lists from the whole-settings list and converts the stored Builds bundles, once per spec. The
 * healing model belongs to no group and is not carried over. The old keys stay as stored. The marker goes last, so a write
 * that storage refuses leaves the step to the next load.
 */
export const splitSavedSettingsOnce = (host: IndividualSimHost<any>): void => {
	const { storage } = host.player.sim.env;
	const markerKey = host.getStorageKey(SAVED_SETTINGS_SPLIT_STORAGE_KEY);
	if (storage.getItem(markerKey) !== null) return;

	const entries = savedDataEntries(readRecord(storage, host.getSavedSettingsStorageKey()), savedSettingsCodec);
	for (const group of SETTINGS_GROUPS) {
		const key = savedGroupStorageKey(host, group);
		const record = readRecord(storage, key);
		const added = entries.filter(({ name }) => !Object.hasOwn(record, name));
		if (!added.length) continue;
		// Spread, since assigning a `__proto__` name would set the prototype.
		const parts = Object.fromEntries(added.map(({ name, data }) => [name, savedSettingsCodec.toJson(groupOf(data, group))]));
		if (!write(storage, key, JSON.stringify({ ...record, ...parts }))) return;
	}

	const holds = (group: SettingsGroup, { name, preset }: BulkSettingsRef): boolean => {
		const { settings, itemSwaps } = presetsOfGroup(host.individualConfig.presets, group);
		return (preset ? [...settings, ...itemSwaps] : entries).some(entry => entry.name === name);
	};
	if (!convertStoredBulkBundles(host.player, holds)) return;

	write(storage, markerKey, '1');
};
