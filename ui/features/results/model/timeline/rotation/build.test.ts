import { ResourceType } from '@generated/proto/spell';
import { ActionId } from '@sim/proto/action_id';
import type { CastLog, ResourceGroupLog } from '@sim/proto/combat_log';
import type { UnitMetrics } from '@sim/proto/sim_result';
import { describe, expect, it } from 'vitest';

import { buildRotationModel, STACK_WINDOW } from './build';
import type { CastItem, CastRow, ResourceItem, ResourceRow } from './types';

const DURATION = 30;

const group = (timestamp: number, valueBefore: number, valueAfter: number) =>
	({ timestamp, valueBefore, valueAfter, maxValue: 1000, logs: [] }) as unknown as ResourceGroupLog;

const unit = (manaLogs: Array<ResourceGroupLog>, castLogs: Array<CastLog> = []) =>
	({
		castLogs,
		auraUptimeLogs: [],
		groupedResourceLogs: new Proxy({}, { get: (_target, key) => (Number(key) === ResourceType.ResourceTypeMana ? manaLogs : []) }),
		pets: [],
		getMeleeActions: () => [],
		getSpellActions: () => [],
	}) as unknown as UnitMetrics;

const manaSlices = (manaLogs: Array<ResourceGroupLog>) => {
	const model = buildRotationModel({ player: unit(manaLogs), targets: [unit([])], duration: DURATION, showGcd: false });
	const row = model.rows.find(r => r.kind === 'resource') as ResourceRow;
	return (row.items as Array<ResourceItem>).map(item => [item.start, item.end]);
};

describe('resource rows', () => {
	// Specs that spend mana before the pull log the spend at a negative time and the next group at 0 s.
	// A next group at 0 is still a next group: the slice before the pull ends there, not at the fight's end.
	it('ends a slice before the pull where the next group starts, even at 0', () => {
		expect(manaSlices([group(-0.1, 1000, 900), group(0, 900, 900), group(0.1, 900, 950)])).toEqual([
			[-0.1, 0],
			[0, 0.1],
			[0.1, DURATION],
		]);
	});
});

const SEAL = ActionId.fromSpellId(20293);

const cast = (timestamp: number): CastLog =>
	({
		actionId: SEAL,
		timestamp,
		castTime: 0,
		gcd: 0,
		effectiveTime: 0,
		travelTime: 0,
		cancelTime: 0,
		delay: 0,
		castCancelledLog: null,
		damageDealtLogs: [],
	}) as unknown as CastLog;

const stacks = (timestamps: Array<number>) => {
	const model = buildRotationModel({ player: unit([], timestamps.map(cast)), targets: [unit([])], duration: DURATION, showGcd: false });
	const row = model.rows.find(r => r.kind === 'cast') as CastRow;
	return (row.items as Array<CastItem>).map(item => item.stack.map(log => log.timestamp));
};

describe('cast stacks', () => {
	it('runs casts closer than the window into one stack, each carrying the casts before it', () => {
		expect(stacks([1, 1, 1.15, 5])).toEqual([[1], [1, 1], [1, 1, 1.15], [5]]);
	});

	it('starts a new stack after a gap of the window or more', () => {
		expect(stacks([1, 1 + STACK_WINDOW + 0.01])).toEqual([[1], [1 + STACK_WINDOW + 0.01]]);
	});
});
