import { DatabaseFilters, IndividualSimSettings, SimSettings, StatFilters } from '@generated/proto/ui';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { envelope, senderStatFilters, viewerFiltersWith, viewerStatFilters } from '@testing/sim/stat_filters';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { JSON_IMPORTER } from './json';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const document = (settings?: SimSettings) => IndividualSimSettings.toJsonString(envelope(settings));

// The viewer's filters before the import, their own stat filters among them.
const viewer = async (statFilters: StatFilters | undefined) => {
	const built = await makeIndividualSim();
	built.sim.setFilters({ ...built.sim.getFilters(), ...viewerFiltersWith(statFilters) });
	return built;
};

beforeAll(() => serveDatabase());

describe('JSON_IMPORTER', () => {
	it("keeps the viewer's stat filters over the ones the document carries", async () => {
		const { sim, host } = await viewer(viewerStatFilters);

		await JSON_IMPORTER.onImport(host, document(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50, statFilters: senderStatFilters }) })));

		expect(StatFilters.equals(sim.getFilters().statFilters!, viewerStatFilters)).toBe(true);
		expect(sim.getFilters().minIlvl).toBe(50);
	});

	it.each([
		['filters without stat filters', document(SimSettings.create({ filters: DatabaseFilters.create({ minIlvl: 50 }) }))],
		['settings without filters', document(SimSettings.create({ iterations: 1000 }))],
	])("keeps the viewer's stat filters through a document with %s", async (_name, data) => {
		const { sim, host } = await viewer(viewerStatFilters);

		await JSON_IMPORTER.onImport(host, data);

		expect(StatFilters.equals(sim.getFilters().statFilters!, viewerStatFilters)).toBe(true);
	});

	it('leaves a viewer with no stat filters without any', async () => {
		const { sim, host } = await viewer(undefined);

		await JSON_IMPORTER.onImport(host, document(SimSettings.create({ filters: DatabaseFilters.create({ statFilters: senderStatFilters }) })));

		expect(sim.getFilters().statFilters).toBeUndefined();
	});
});
