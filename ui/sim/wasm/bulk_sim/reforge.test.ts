// A candidate the gem optimizer cannot bring within the batch's stat constraints must keep its own
// gear: the optimizer only knows the gems in its pool, so its verdict says nothing about the gems the
// candidate already has. The final-stats check after the pre-pass is what decides whether it is
// simmed; the pre-pass must neither drop nor flag it.
import { BulkGearCandidate, BulkSimRequest, BulkStatConstraint, Raid, RaidSimRequest, ReforgeOptimizeRequest } from '@generated/proto/api';
import { EquipmentSpec, ItemSpec, Stat } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import type { SimSignals } from '../../sim_signal_manager';
import type { WorkerPool } from '../../workers/worker_pool';
import { optimizeReforgeCandidates } from './reforge';

const optimizeReforgeGear = vi.hoisted(() => vi.fn());
vi.mock('../reforge_optimizer', async importOriginal => ({ ...(await importOriginal<typeof import('../reforge_optimizer')>()), optimizeReforgeGear }));

const gear = (gemId: number) => EquipmentSpec.create({ items: [ItemSpec.create({ id: 100, gems: [gemId] })] });
const signals = { abort: { isTriggered: () => false } } as unknown as SimSignals;
const workerPool = { getNumWorkers: () => 2 } as unknown as WorkerPool;

describe('optimizeReforgeCandidates', () => {
	it('keeps the candidate its own gear when no gem choice meets the stat constraints', async () => {
		optimizeReforgeGear.mockResolvedValue({ gear: null, infeasibleStatConstraints: true });
		const candidate = BulkGearCandidate.create({ index: 3, gear: gear(24033) });
		const request = BulkSimRequest.create({
			baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24030) }] }] }) }),
			candidates: [candidate],
			reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }] }),
			bulkSettings: { statConstraints: [BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatStamina }, value: 1000 })] },
		});

		const { request: next, aborted } = await optimizeReforgeCandidates(request, workerPool, vi.fn(), signals);

		expect(aborted).toBe(false);
		expect(next.candidates).toEqual([BulkGearCandidate.create({ index: 3, gear: gear(24033) })]);
		expect(optimizeReforgeGear).toHaveBeenCalledTimes(1);
		// Not reported as optimized: those entries go into the 14-day gem cache.
		expect(next.optimizedCandidates).toEqual([]);
	});

	// Such as a meta helm over two coloured sockets, which no gems from the pool activate. Solved again with no gems to
	// choose from, it came back with every coloured socket empty.
	it('keeps the candidate its own gems when the solve fails, solves it once and does not report it as optimized', async () => {
		const stripped = EquipmentSpec.create({ items: [ItemSpec.create({ id: 100 })] });
		optimizeReforgeGear
			.mockReset()
			.mockResolvedValue({ gear: stripped, infeasibleStatConstraints: false })
			.mockResolvedValueOnce({ gear: null, infeasibleStatConstraints: false });
		const onOptimized = vi.fn();
		const request = BulkSimRequest.create({
			baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24030) }] }] }) }),
			candidates: [BulkGearCandidate.create({ index: 3, gear: gear(24033) })],
			reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }] }),
		});

		const { request: next } = await optimizeReforgeCandidates(request, workerPool, vi.fn(), signals, onOptimized);

		expect(next.candidates).toEqual([BulkGearCandidate.create({ index: 3, gear: gear(24033) })]);
		expect(optimizeReforgeGear).toHaveBeenCalledTimes(1);
		expect(next.optimizedCandidates).toEqual([]);
		expect(onOptimized).not.toHaveBeenCalled();
	});

	// sim.ts writes an aborted run's optimized candidates to the gem cache too.
	it('reports only the solved candidates of an aborted run', async () => {
		let aborted = false;
		optimizeReforgeGear.mockReset().mockImplementation(async (_raid, _request, candidateGear: EquipmentSpec) => {
			const failed = candidateGear.items[0].gems[0] === 24033;
			return { gear: failed ? null : gear(24036), infeasibleStatConstraints: false };
		});
		const request = BulkSimRequest.create({
			baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24030) }] }] }) }),
			candidates: [BulkGearCandidate.create({ index: 0, gear: gear(24033) }), BulkGearCandidate.create({ index: 1, gear: gear(24035) })],
			reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }] }),
		});

		const { request: next } = await optimizeReforgeCandidates(
			request,
			{ getNumWorkers: () => 1 } as unknown as WorkerPool,
			vi.fn(),
			{ abort: { isTriggered: () => aborted } } as unknown as SimSignals,
			() => {
				aborted = true;
			},
		);

		expect(next.optimizedCandidates).toEqual([BulkGearCandidate.create({ index: 1, gear: gear(24036) })]);
	});

	// A Builds request's baseline is one of its candidates, so a candidate gemmed into the stand-in baseline's gear stays.
	it('keeps a candidate in the base request’s gear on a Builds request, and drops it on any other', async () => {
		optimizeReforgeGear.mockReset().mockResolvedValue({ gear: gear(24030), infeasibleStatConstraints: false });
		const request = (baselineFromCandidates: boolean) =>
			BulkSimRequest.create({
				baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24030) }] }] }) }),
				candidates: [BulkGearCandidate.create({ index: 0, gear: gear(24033) })],
				reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }] }),
				baselineFromCandidates,
			});

		const builds = await optimizeReforgeCandidates(request(true), workerPool, vi.fn(), signals);
		const gearMode = await optimizeReforgeCandidates(request(false), workerPool, vi.fn(), signals);

		expect(builds.request.candidates).toEqual([BulkGearCandidate.create({ index: 0, gear: gear(24030) })]);
		expect(gearMode.request.candidates).toEqual([]);
	});

	// Two bundles' gear sets with the same items and other gems are two setups, which the pre-pass can regem alike.
	it('keeps the lowest index of a Builds request’s candidates regemmed alike, whichever solve ends first', async () => {
		optimizeReforgeGear.mockReset().mockImplementation(async (_raid, _request, candidateGear: EquipmentSpec) => {
			// The first candidate's solve ends last.
			if (candidateGear.items[0].gems[0] === 24033) await new Promise(resolve => setTimeout(resolve, 5));
			return { gear: gear(24030), infeasibleStatConstraints: false };
		});
		const request = BulkSimRequest.create({
			baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24033) }] }] }) }),
			candidates: [BulkGearCandidate.create({ index: 0, gear: gear(24033) }), BulkGearCandidate.create({ index: 1, gear: gear(24035) })],
			reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }] }),
			baselineFromCandidates: true,
		});

		const { request: next } = await optimizeReforgeCandidates(request, workerPool, vi.fn(), signals);

		expect(next.candidates).toEqual([BulkGearCandidate.create({ index: 0, gear: gear(24030) })]);
	});

	// The solver reads the constraints from the gem optimizer's own request, the copy the gem cache
	// key is made from, so the two cannot drift apart. The batch settings' copy is a fallback for a
	// request that set none there.
	describe('the stat constraints the solver is given', () => {
		const staminaAtLeast = (value: number) => BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatStamina }, value });
		const solverConstraints = async (reforgeConstraints: BulkStatConstraint[], settingsConstraints: BulkStatConstraint[]) => {
			optimizeReforgeGear.mockReset().mockResolvedValue({ gear: gear(24030), infeasibleStatConstraints: false });
			await optimizeReforgeCandidates(
				BulkSimRequest.create({
					baseRequest: RaidSimRequest.create({ raid: Raid.create({ parties: [{ players: [{ equipment: gear(24030) }] }] }) }),
					candidates: [BulkGearCandidate.create({ index: 0, gear: gear(24033) })],
					reforgeRequest: ReforgeOptimizeRequest.create({ gemOptions: [{ id: 24030 }], statConstraints: reforgeConstraints }),
					bulkSettings: { statConstraints: settingsConstraints },
				}),
				workerPool,
				vi.fn(),
				signals,
			);
			return (optimizeReforgeGear.mock.calls[0][1] as ReforgeOptimizeRequest).statConstraints;
		};

		it("are the gem optimizer request's own", async () => {
			expect(await solverConstraints([staminaAtLeast(500)], [staminaAtLeast(1000)])).toEqual([staminaAtLeast(500)]);
		});

		it("fall back to the batch settings' when the request has none", async () => {
			expect(await solverConstraints([], [staminaAtLeast(1000)])).toEqual([staminaAtLeast(1000)]);
		});
	});
});
