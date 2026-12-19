import { IndividualSimSettings } from '@generated/proto/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Player } from '../player/player';
import type { StatSweepSettings } from '../settings/stat_sweep_settings';
import type { StatWeightActionSettings } from '../settings/stat_weight_settings';
import { loadIndividualSettings, UNREADABLE_SETTINGS_SUFFIX } from './persistence';

const STORAGE_KEY = 'test__currentSettings__';
const UNREADABLE_KEY = STORAGE_KEY + UNREADABLE_SETTINGS_SUFFIX;
const DEFAULTS = IndividualSimSettings.create({ targetDummies: 7 });

const load = (saved: string | null, { full = false, loadStatWeights = () => {} } = {}) => {
	const stored = new Map<string, string>(saved == null ? [] : [[STORAGE_KEY, saved]]);
	const env = {
		storage: {
			getItem: (key: string) => stored.get(key) ?? null,
			setItem: (key: string, value: string) => {
				if (full && !stored.has(key)) throw new DOMException('full', 'QuotaExceededError');
				stored.set(key, value);
			},
		},
		location: { hash: '', search: '', setHash: () => {} },
		onPageHide: () => () => {},
	};
	loadIndividualSettings(
		{ applyDefaults: () => {}, toProto: () => DEFAULTS, fromProto: () => {} },
		{
			storageKey: STORAGE_KEY,
			player: { sim: { env, applyLoadedSettings: (apply: () => void) => apply() }, setName: () => {} } as unknown as Player<any>,
			autosaveSubscribe: () => () => {},
			statWeightSettings: { load: loadStatWeights } as unknown as StatWeightActionSettings,
			statSweepSettings: { load: () => {} } as unknown as StatSweepSettings,
		},
	);
	return stored;
};

afterEach(() => vi.restoreAllMocks());

describe('loadIndividualSettings', () => {
	it.each([
		['is not JSON', '{"player":'],
		['holds a value the protos refuse', '{"player":{"equipment":"all of it"}}'],
	])('keeps a copy of an autosave that %s, since the defaults are saved over it', (_name, saved) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		const stored = load(saved);

		expect(stored.get(UNREADABLE_KEY)).toBe(saved);
		expect(stored.get(STORAGE_KEY)).toBe(IndividualSimSettings.toJsonString(DEFAULTS));
		expect(warn).toHaveBeenCalledWith(expect.stringContaining(UNREADABLE_KEY));
	});

	it('still loads the page when storage has no room for the copy', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const loadStatWeights = vi.fn();

		const stored = load('{"player":', { full: true, loadStatWeights });

		expect(loadStatWeights).toHaveBeenCalled();
		expect(stored.has(UNREADABLE_KEY)).toBe(false);
	});

	it('keeps no copy of an autosave it could read, nor of none', () => {
		expect(load('{"player":{}}').has(UNREADABLE_KEY)).toBe(false);
		expect(load(null).has(UNREADABLE_KEY)).toBe(false);
	});
});
