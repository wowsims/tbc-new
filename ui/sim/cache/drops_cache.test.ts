import { BulkSettings, BulkSimRequest, PrecisionMetric, RaidSimRequest, ReforgeOptimizeRequest, ReforgeSettings, SimPrecision } from '@generated/proto/api';
import { EquipmentSpec, ItemSpec, Race } from '@generated/proto/common';
import { RELEASE, withRelease } from '@testing/build_info';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dropsBaselineKey, dropsCacheKey, dropsCacheOn, readDropsCache, writeDropsCache } from './drops_cache';

const request = ({
	requestId = 'a',
	seed = 7n,
	race = Race.RaceHuman,
	items = [30],
	database = true,
	iterations = 100,
	precision = undefined as Partial<SimPrecision> | undefined,
} = {}) =>
	BulkSimRequest.create({
		requestId,
		baseRequest: RaidSimRequest.create({
			requestId,
			raid: { parties: [{ players: [{ race, database: database ? { items: [{ id: 30 }] } : undefined }] }] },
			simOptions: { iterations, randomSeed: seed, precision: precision && SimPrecision.create(precision) },
		}),
		bulkSettings: BulkSettings.create({ singleChange: true, items: items.map(id => ItemSpec.create({ id })) }),
		allResults: true,
	});

describe('dropsCacheKey', () => {
	let restore: () => void;
	beforeEach(() => {
		restore = withRelease(RELEASE);
	});
	afterEach(() => restore());

	it('leaves out the request ids, the player database and the selected items', () => {
		expect(dropsCacheKey(request({ requestId: 'b', items: [31, 32], database: false }))).toBe(dropsCacheKey(request()));
	});

	it('moves with the seed, the iterations the ranking finishes at, any other field of the request, and the build', () => {
		const key = dropsCacheKey(request());
		expect(dropsCacheKey(request({ seed: 8n }))).not.toBe(key);
		expect(dropsCacheKey(request({ iterations: 200 }))).not.toBe(key);
		expect(dropsCacheKey(request({ race: Race.RaceOrc }))).not.toBe(key);
		expect(dropsCacheKey({ ...request(), allResults: false })).not.toBe(key);
		withRelease({ ...RELEASE, commit: 'other' });
		expect(dropsCacheKey(request())).not.toBe(key);
	});

	it('moves with the Target ± and not with the Max', () => {
		const key = dropsCacheKey(request({ iterations: 0, precision: { targetErrorPct: 0.1, maxIterationMultiplier: 100 } }));
		expect(dropsCacheKey(request({ iterations: 0, precision: { targetErrorPct: 0.1, maxIterationMultiplier: 500 } }))).toBe(key);
		expect(dropsCacheKey(request({ iterations: 0, precision: { targetErrorPct: 0.2, maxIterationMultiplier: 100 } }))).not.toBe(key);
	});

	it('moves with the ranking metric, and a DPS ranking keeps the key of a request that names none', () => {
		const key = dropsCacheKey(request());
		expect(dropsCacheKey({ ...request(), rankingMetric: PrecisionMetric.PrecisionMetricDps })).toBe(key);
		expect(dropsCacheKey({ ...request(), rankingMetric: PrecisionMetric.PrecisionMetricDtps })).not.toBe(key);
		expect(dropsCacheKey({ ...request(), rankingMetric: PrecisionMetric.PrecisionMetricTmi })).not.toBe(
			dropsCacheKey({ ...request(), rankingMetric: PrecisionMetric.PrecisionMetricDtps }),
		);
	});
});

describe('dropsCacheKey with the gem optimizer', () => {
	const gems = (fields: Partial<ReforgeOptimizeRequest> = {}) =>
		dropsCacheKey({ ...request(), reforgeRequest: ReforgeOptimizeRequest.create({ requestId: 'r', gemOptions: [{ id: 1 }, { id: 2 }], ...fields }) });

	it('moves with the optimizer’s settings and its being on, and not with its request id or the order of its gems', () => {
		const key = gems();
		expect(key).not.toBe(dropsCacheKey(request()));
		expect(gems({ requestId: 's', debug: true, gemOptions: [{ id: 2 }, { id: 1 }] as ReforgeOptimizeRequest['gemOptions'] })).toBe(key);
		expect(gems({ gemOptions: [{ id: 1 }] as ReforgeOptimizeRequest['gemOptions'] })).not.toBe(key);
		expect(gems({ settings: ReforgeSettings.create({ maxGemPhase: 2 }) })).not.toBe(key);
	});
});

describe('dropsBaselineKey', () => {
	const helm = (gems: number[]) => EquipmentSpec.create({ items: [{ id: 30, gems }] });

	it('tells a baseline apart by its gems and by how it got them', () => {
		const key = dropsBaselineKey(helm([1, 2]), 'regemmed');
		expect(dropsBaselineKey(helm([1, 2]), 'regemmed')).toBe(key);
		expect(dropsBaselineKey(helm([2, 1]), 'regemmed')).not.toBe(key);
		expect(dropsBaselineKey(helm([1, 2]), 'regemmed_unconstrained')).not.toBe(key);
	});
});

describe('dropsCacheOn', () => {
	afterEach(() => vi.unstubAllEnvs());

	it('holds only in a production build that names its commit, never under vite serve or a development build', () => {
		vi.stubEnv('PROD', true);
		vi.stubEnv('MODE', 'production');
		expect(dropsCacheOn()).toBe(false);
		const restore = withRelease(RELEASE);
		expect(dropsCacheOn()).toBe(true);
		vi.stubEnv('MODE', 'development');
		expect(dropsCacheOn()).toBe(false);
		vi.stubEnv('MODE', 'production');
		vi.stubEnv('PROD', false);
		expect(dropsCacheOn()).toBe(false);
		restore();
	});
});

describe('the Drops cache store', () => {
	// The test DOM has no IndexedDB, so every call fails as a broken database would.
	it('reads a failing database as holding nothing and stores into it without an error', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		await expect(writeDropsCache([{ key: 'k:30', entry: { rows: [], skipped: false, baseline: '' } }])).resolves.toBeUndefined();
		expect(await readDropsCache(['k:30'])).toEqual(new Map());
	});
});
