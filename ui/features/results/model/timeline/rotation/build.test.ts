import { ResourceType } from '@generated/proto/spell';
import type { ResourceGroupLog } from '@sim/proto/combat_log';
import type { UnitMetrics } from '@sim/proto/sim_result';
import { describe, expect, it } from 'vitest';

import { buildRotationModel } from './build';
import type { ResourceItem, ResourceRow } from './types';

const DURATION = 30;

const group = (timestamp: number, valueBefore: number, valueAfter: number) =>
	({ timestamp, valueBefore, valueAfter, maxValue: 1000, logs: [] }) as unknown as ResourceGroupLog;

const unit = (manaLogs: Array<ResourceGroupLog>) =>
	({
		castLogs: [],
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
