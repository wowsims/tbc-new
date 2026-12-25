import type { Env } from '@sim/state/env';

import { isRecord } from '../utils/is_record';

export const UPGRADES_SETTINGS_STORAGE_KEY = '__upgradesSettings__';

export const SAVED_VERSION = 2;

export function forgetSelectedGearSets(storage: Env['storage'], key: string): void {
	try {
		const raw = storage.getItem(key);
		if (raw === null) return;
		const saved: unknown = JSON.parse(raw);
		if (!isRecord(saved) || saved.version !== SAVED_VERSION || !isRecord(saved.settings)) return;
		const { defaultsFor: _forgotten, ...settings } = saved.settings;
		storage.setItem(key, JSON.stringify({ ...saved, settings: { ...settings, selectedSetKeys: [] } }));
	} catch {}
}
