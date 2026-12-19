import { PrecisionMetric, Raid as RaidProto, RaidSimRequest, SimPrecision } from '@generated/proto/api';
import { ArmorType, EquipmentSpec } from '@generated/proto/common';
import { PrecisionMode, SimSettings } from '@generated/proto/ui';
import { describe, expect, it, vi } from 'vitest';

import { simMaxIterations } from './settings/precision';
import { SHOW_POWER_TOOLS_STORAGE_KEY, Sim } from './sim';
import type { Env } from './state/env';
import { ROUND_DEFAULT_TARGET_ERROR_PCT } from './wasm/rounds_constants_auto_gen';

vi.mock('./workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		computeStats = () => new Promise(() => {});
	},
}));

vi.mock('./proto/database', () => ({
	Database: { get: () => Promise.resolve({}), loadLeftoversIfNecessary: () => Promise.resolve() },
}));

const makeEnv = (): Env => ({
	storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
	location: { hash: '', search: '', href: 'http://localhost/', hostname: 'localhost', setHash: () => {} },
	hardwareConcurrency: 1,
	onPageHide: () => () => {},
});

// A sim whose one player has the spec's tank and healer flags, and whose request carries an empty raid.
const makeSim = ({ isTankSpec = false, isHealingSpec = false } = {}) => {
	const sim = new Sim({ env: makeEnv(), storedItems: EquipmentSpec.create() });
	const player = { getPlayerSpec: () => ({ isTankSpec, isHealingSpec }), getPlayerClass: () => ({ armorTypes: [ArmorType.ArmorTypeCloth] }) };
	vi.spyOn(sim.raid, 'getActivePlayers').mockReturnValue([player] as any);
	vi.spyOn(sim, 'getModifiedRaidProto').mockReturnValue(RaidProto.create());
	return sim;
};

const loaded = (saved: Partial<SimSettings>) => {
	const sim = makeSim();
	sim.fromProto(SimSettings.create(saved));
	return { mode: sim.getPrecisionMode(), target: sim.getPrecisionTarget(), max: sim.getMaxIterationMultiplier(), iterations: sim.getIterations() };
};

describe('Sim precision settings', () => {
	it('starts at the default Target ± with the default Max', () => {
		const sim = makeSim();

		expect([sim.getPrecisionMode(), sim.getPrecisionTarget(), sim.getMaxIterationMultiplier()]).toEqual([
			'target',
			ROUND_DEFAULT_TARGET_ERROR_PCT,
			Sim.DEFAULT_MAX_ITERATION_MULTIPLIER,
		]);
	});

	it('keeps the mode, the target and Max through toProto and fromProto, a Max of 0 included', () => {
		for (const max of [5, 0]) {
			const sim = makeSim();
			sim.setPrecisionMode('iterations');
			sim.setPrecisionTarget(0.35);
			sim.setMaxIterationMultiplier(max);

			const loadedSim = makeSim();
			loadedSim.fromProto(sim.toProto());

			expect([loadedSim.getPrecisionMode(), loadedSim.getPrecisionTarget(), loadedSim.getMaxIterationMultiplier()]).toEqual(['iterations', 0.35, max]);
		}
	});

	it('loads settings saved without a mode at no count, the default count or 25,000 as the default Target ± and Max', () => {
		for (const iterations of [0, Sim.DEFAULT_ITERATIONS, 25000]) {
			expect(loaded({ precisionMode: PrecisionMode.PrecisionModeUnknown, iterations })).toMatchObject({
				mode: 'target',
				target: ROUND_DEFAULT_TARGET_ERROR_PCT,
				max: Sim.DEFAULT_MAX_ITERATION_MULTIPLIER,
			});
		}
	});

	it('loads settings saved without a mode at any other count as that many iterations', () => {
		expect(loaded({ precisionMode: PrecisionMode.PrecisionModeUnknown, iterations: 3000 })).toMatchObject({ mode: 'iterations', iterations: 3000 });
	});

	it('loads a saved mode as saved, and a target of 0 or less as the default', () => {
		expect(loaded({ precisionMode: PrecisionMode.PrecisionModeIterations, iterations: 12500, targetErrorPct: 0.5 })).toMatchObject({
			mode: 'iterations',
			target: 0.5,
		});
		expect(loaded({ precisionMode: PrecisionMode.PrecisionModeTarget, targetErrorPct: 0, maxIterationMultiplier: 4 })).toMatchObject({
			mode: 'target',
			target: ROUND_DEFAULT_TARGET_ERROR_PCT,
			max: 4,
		});
		expect(loaded({ precisionMode: PrecisionMode.PrecisionModeTarget, targetErrorPct: -0.5 })).toMatchObject({
			target: ROUND_DEFAULT_TARGET_ERROR_PCT,
		});
	});
});

const simWithPowerTools = (flags?: Parameters<typeof makeSim>[0]) => {
	const sim = makeSim(flags);
	sim.setShowPowerTools(true);
	return sim;
};

describe('Sim.makeRaidSimRequest precision', () => {
	it('sends no precision unless asked, even in Target ± mode', () => {
		const sim = simWithPowerTools();
		sim.setPrecisionMode('target');

		const { simOptions } = sim.makeRaidSimRequest();

		expect(simOptions!.precision).toBeUndefined();
		expect(simOptions!.iterations).toBe(Sim.DEFAULT_ITERATIONS);
	});

	it('runs Target ± with its Max in the precision and no count, up to the largest count with no Max and up to Max thousand with one', () => {
		const sim = simWithPowerTools();
		sim.setPrecisionMode('target');
		sim.setPrecisionTarget(0.3);
		sim.setMaxIterationMultiplier(0);

		const uncapped = sim.makeRaidSimRequest({ precision: true }).simOptions!;
		sim.setMaxIterationMultiplier(5);
		const capped = sim.makeRaidSimRequest({ precision: true }).simOptions!;

		expect(uncapped.precision).toEqual(SimPrecision.create({ targetErrorPct: 0.3, metric: PrecisionMetric.PrecisionMetricDps }));
		expect(uncapped.iterations).toBe(0);
		expect(simMaxIterations(uncapped)).toBe(2147483647);
		expect(capped.precision!.maxIterationMultiplier).toBe(5);
		expect(capped.iterations).toBe(0);
		expect(simMaxIterations(capped)).toBe(5000);
	});

	it('holds a Max past the largest count at the largest count', () => {
		const sim = simWithPowerTools();
		sim.setMaxIterationMultiplier(3_000_000_000);

		const request = sim.makeRaidSimRequest({ precision: true });

		expect(simMaxIterations(request.simOptions!)).toBe(2147483647);
		expect(() => RaidSimRequest.toBinary(request)).not.toThrow();
	});

	it('targets TPS for a tank spec and HPS for a healing spec', () => {
		const metricOf = (flags: { isTankSpec?: boolean; isHealingSpec?: boolean }) =>
			simWithPowerTools(flags).makeRaidSimRequest({ precision: true }).simOptions!.precision!.metric;

		expect(metricOf({ isTankSpec: true })).toBe(PrecisionMetric.PrecisionMetricTps);
		expect(metricOf({ isHealingSpec: true })).toBe(PrecisionMetric.PrecisionMetricHps);
	});

	it('keeps a fixed count in Iterations mode', () => {
		const sim = simWithPowerTools();
		sim.setPrecisionMode('iterations');
		sim.setIterations(3000);

		const { precision, iterations } = sim.makeRaidSimRequest({ precision: true }).simOptions!;

		expect([precision, iterations]).toEqual([undefined, 3000]);
	});

	it('takes the defaults without power tools, up to 100,000 iterations, whatever is saved, and the saved precision again with them', () => {
		const sim = simWithPowerTools();
		sim.setPrecisionMode('iterations');
		sim.setIterations(3000);
		sim.setPrecisionTarget(0.05);
		sim.setMaxIterationMultiplier(5);
		// The ± and the most iterations a Simulate run takes, then a fixed-count caller's count.
		const sent = () => {
			const options = sim.makeRaidSimRequest({ precision: true }).simOptions!;
			return [options.precision?.targetErrorPct, simMaxIterations(options), sim.makeRaidSimRequest().simOptions!.iterations];
		};

		sim.setShowPowerTools(false);
		expect(sent()).toEqual([ROUND_DEFAULT_TARGET_ERROR_PCT, 100_000, Sim.DEFAULT_ITERATIONS]);
		expect([sim.getPrecisionMode(), sim.getIterations(), sim.getPrecisionTarget(), sim.getMaxIterationMultiplier()]).toEqual(['iterations', 3000, 0.05, 5]);

		sim.setShowPowerTools(true);
		expect(sent()).toEqual([undefined, 3000, 3000]);
	});
});

describe('Show power tools', () => {
	const storedEnv = (storage: Map<string, string>): Env => ({
		...makeEnv(),
		storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
	});

	it("is off by default, and one stored setting for every spec page, outside a page's saved settings, which its defaults keep", () => {
		const storage = new Map<string, string>();
		const first = new Sim({ env: storedEnv(storage), storedItems: EquipmentSpec.create() });
		expect(first.getShowPowerTools()).toBe(false);

		first.setShowPowerTools(true);
		const next = new Sim({ env: storedEnv(storage), storedItems: EquipmentSpec.create() });

		expect(SHOW_POWER_TOOLS_STORAGE_KEY).toBe('__tbc_new_showpowertools');
		expect(next.getShowPowerTools()).toBe(true);
		expect(SimSettings.toJsonString(next.toProto())).not.toContain('owerTools');

		next.applyDefaults(false, false);
		expect(next.getShowPowerTools()).toBe(true);
	});

	it('stays off on the next page once turned off', () => {
		const storage = new Map<string, string>();
		new Sim({ env: storedEnv(storage), storedItems: EquipmentSpec.create() }).setShowPowerTools(true);
		new Sim({ env: storedEnv(storage), storedItems: EquipmentSpec.create() }).setShowPowerTools(false);

		expect(new Sim({ env: storedEnv(storage), storedItems: EquipmentSpec.create() }).getShowPowerTools()).toBe(false);
	});
});
