import { Race } from '@generated/proto/common';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

it('Player.setRace keeps the race when the new one is no race of this build', async () => {
	serveDatabase();
	const { player } = await makeIndividualSim();
	player.setRace(Race.RaceOrc);

	player.setRace(77 as Race);

	expect(player.getRace()).toBe(Race.RaceOrc);
});
