import { UIStat } from '@generated/proto/api';
import { PseudoStat, Stat } from '@generated/proto/common';
import { SavedStatSweepSettings } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import type { Player } from '../player/player';
import { UnitStat } from '../proto/stats';
import { createSimStore } from '../state/sim_store';
import { StatSweepSettings } from './stat_sweep_settings';

const KEY = 'stat-sweep-settings-test';

const DEFAULTS = {
	stats: null,
	range: 100,
	step: 10,
	metric: 'dps',
	showSpread: true,
	precisionMode: 'target',
	iterations: 0,
	target: 1,
	maxIterationMultiplier: 100,
};

const settingsOn = (storage: Map<string, string>) => {
	const player = {
		storeKey: 0,
		sim: {
			store: createSimStore(),
			env: { storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) } },
		},
	} as unknown as Player<any>;
	return new StatSweepSettings(player, KEY);
};

describe('StatSweepSettings', () => {
	it('loads back the stored stats in order, range, step, metric and precision, a pseudo stat in fractions of a point', () => {
		const storage = new Map<string, string>();
		const stats = [UnitStat.fromPseudoStat(PseudoStat.PseudoStatSpellHitPercent), UnitStat.fromStat(Stat.StatMeleeCritRating)];
		const stored = {
			range: 2.5,
			step: 0.5,
			metric: 'tmi',
			showSpread: false,
			precisionMode: 'target',
			iterations: 4000,
			target: 0.5,
			maxIterationMultiplier: 8,
		} as const;
		settingsOn(storage).set({ stats, ...stored });

		const loaded = settingsOn(storage);
		loaded.load();

		expect(loaded.values.stats?.map(stat => stat.getKey())).toEqual(stats.map(stat => stat.getKey()));
		expect(loaded.values).toMatchObject(stored);
	});

	it('reads unset fields as the defaults', () => {
		const loaded = settingsOn(new Map([[KEY, SavedStatSweepSettings.toJsonString(SavedStatSweepSettings.create())]]));
		loaded.load();

		expect(loaded.values).toEqual(DEFAULTS);
	});

	it('drops a stored stat that names neither a stat nor a pseudo stat, and reads none left as no stats', () => {
		const stored = (stats: object[]) => new Map([[KEY, JSON.stringify({ stats, range: 50 })]]);
		const kept = settingsOn(stored([{ apiVersion: 1 }, UIStat.toJson(UnitStat.fromStat(Stat.StatMeleeHitRating).toProto()) as object]));
		kept.load();
		const none = settingsOn(stored([{ apiVersion: 1 }]));
		none.load();

		expect(kept.values.stats?.map(stat => stat.getKey())).toEqual([UnitStat.fromStat(Stat.StatMeleeHitRating).getKey()]);
		expect(none.values).toMatchObject({ stats: null, range: 50, step: 10 });
	});

	it('does not rewrite storage for the same stats in a new list or unchanged values', () => {
		const storage = new Map<string, string>();
		const settings = settingsOn(storage);
		settings.set({ stats: [UnitStat.fromStat(Stat.StatMeleeHitRating), UnitStat.fromStat(Stat.StatMeleeCritRating)] });
		storage.clear();
		settings.set({ stats: [UnitStat.fromStat(Stat.StatMeleeHitRating), UnitStat.fromStat(Stat.StatMeleeCritRating)], range: 100 });
		settings.set({ metric: 'dps', showSpread: true, target: 1 });

		expect(storage.has(KEY)).toBe(false);
	});

	it('goes back to the defaults', () => {
		const settings = settingsOn(new Map());
		settings.set({ stats: [], range: 40, metric: 'tps', showSpread: false, precisionMode: 'target' });
		settings.applyDefaults();

		expect(settings.values).toEqual(DEFAULTS);
	});
});
