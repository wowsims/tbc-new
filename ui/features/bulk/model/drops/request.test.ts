import { BulkStatConstraint, ReforgeSettings } from '@generated/proto/api';
import { APLAction, APLListItem, APLRotation, APLRotation_Type as APLRotationType, APLValue } from '@generated/proto/apl';
import { RaidBuffs, Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { bulkState } from '@sim/settings/bulk_settings';
import type { ReforgeOptimizeConfig } from '@sim/sim';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { setBulkStatConstraints } from '../gear/settings';
import { initBulk } from '../init';
import { setBulkMode } from '../mode';
import { dropsRequest, dropsRequestKey, dropsSetupKey } from './request';

// The count never answers, so the slice holds what the count writes before it asks.
vi.mock('@sim/workers/worker_pool', async () => {
	const idle = (await import('@testing/sim/worker_pool')).idleWorkerPool();
	return {
		...idle,
		WorkerPool: class extends idle.WorkerPool {
			bulkCombinationCount = () => new Promise(() => {});
		},
	};
});

beforeAll(() => serveDatabase());

// A real sim whose bulk settings `initBulk` seeds, with the Drops count running on every input change.
const dropsSim = async () => {
	const built = await makeIndividualSim();
	Object.assign(built.host, { handleCrash: vi.fn() });
	initBulk(built.host);
	setBulkMode(built.player, 'drops');
	await vi.waitFor(() => expect(bulkState(built.player).dropsCurrentKey).not.toBeNull());
	return built;
};

describe('dropsRequestKey', () => {
	it('reads the same for the same setup, and moves with the encounter and the raid buffs, back once each is undone', async () => {
		const { sim, host } = await dropsSim();
		const key = () => dropsRequestKey(sim, dropsRequest(host));
		const run = key();
		expect(key()).toBe(run);

		const duration = sim.encounter.getDuration();
		sim.encounter.setDuration(duration + 60);
		expect(key()).not.toBe(run);
		sim.encounter.setDuration(duration);
		expect(key()).toBe(run);

		const buffs = sim.raid.getBuffs();
		sim.raid.setBuffs(RaidBuffs.create({ ...buffs, bloodlust: !buffs.bloodlust }));
		expect(key()).not.toBe(run);
		sim.raid.setBuffs(buffs);
		expect(key()).toBe(run);
	});

	it('stays the same when Simulate’s precision changes, which a Drops request does not send', async () => {
		const { sim, host } = await dropsSim();
		sim.setShowPowerTools(true);
		sim.setPrecisionMode('iterations');
		const run = dropsRequestKey(sim, dropsRequest(host));

		sim.setIterations(sim.getIterations() + 1000);
		sim.setPrecisionTarget(sim.getPrecisionTarget() * 2);
		sim.setPrecisionMode('target');

		expect(dropsRequestKey(sim, dropsRequest(host))).toBe(run);
	});

	it('stays the same when the rotation editor gives a value a uuid in place, and moves with an edit of the value', async () => {
		const { sim, player, host } = await dropsSim();
		const condition = (val: string) => APLValue.create({ value: { oneofKind: 'const', const: { val } } });
		player.setAplRotation(
			APLRotation.create({
				type: APLRotationType.TypeAPL,
				priorityList: [APLListItem.create({ action: APLAction.create({ condition: condition('1') }) })],
			}),
		);
		const key = () => dropsRequestKey(sim, dropsRequest(host));
		const run = key();

		player.aplRotation.priorityList[0].action!.condition!.uuid = { value: 'minted' };
		expect(key()).toBe(run);

		player.setAplRotation(
			APLRotation.create({
				type: APLRotationType.TypeAPL,
				priorityList: [APLListItem.create({ action: APLAction.create({ condition: condition('2') }) })],
			}),
		);
		expect(key()).not.toBe(run);
	});

	it('moves with the stat constraints and the gem optimizer’s settings', async () => {
		const { sim, player, host } = await dropsSim();
		const key = (reforgeConfig?: ReforgeOptimizeConfig) => dropsRequestKey(sim, { ...dropsRequest(host), reforgeConfig });
		const gemConfig = (maxGemPhase: number): ReforgeOptimizeConfig => ({
			gear: player.getGear(),
			preCapEPWeights: new Stats(),
			undershootCaps: new Stats(),
			settings: ReforgeSettings.create({ maxGemPhase }),
			softCaps: [],
		});
		const run = key();
		expect(new Set([run, key(gemConfig(1)), key(gemConfig(2))]).size).toBe(3);

		setBulkStatConstraints(player, [BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat: Stat.StatStamina }, value: 900 })]);
		expect(dropsRequest(host).bulkSettings.statConstraints).toHaveLength(1);
		expect(key()).not.toBe(run);
	});

	it('reads as no key when the request cannot be built', async () => {
		const { sim, host } = await dropsSim();
		vi.spyOn(sim, 'makeBulkSimRequest').mockImplementation(() => {
			throw new Error('no raid');
		});

		expect(dropsRequestKey(sim, dropsRequest(host))).toBeNull();
	});
});

describe('the Drops count', () => {
	it('keeps the key as the request stands on every input change, an encounter change in Gear once Drops is picked again', async () => {
		const { sim, player, host } = await dropsSim();
		const run = bulkState(player).dropsCurrentKey;

		sim.encounter.setDuration(sim.encounter.getDuration() + 60);
		const edited = dropsSetupKey(sim, dropsRequest(host));
		expect(bulkState(player).dropsCurrentKey).toBe(edited);
		expect(edited).not.toBe(run);

		sim.encounter.setDuration(sim.encounter.getDuration() - 60);
		expect(bulkState(player).dropsCurrentKey).toBe(run);

		setBulkMode(player, 'gear');
		sim.encounter.setDuration(sim.encounter.getDuration() + 60);
		expect(bulkState(player).dropsCurrentKey).toBe(run);
		setBulkMode(player, 'drops');
		expect(bulkState(player).dropsCurrentKey).toBe(edited);
	});
});
