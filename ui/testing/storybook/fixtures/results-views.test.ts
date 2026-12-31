import { describe, expect, it } from 'vitest';

import { loadAttackRows, loadTopline } from './results-views';

describe('results view fixtures', () => {
	it('builds the topline and its deltas against the weaker reference without the item database', async () => {
		const { metrics, referenceDiffs } = await loadTopline();

		expect(metrics.map(metric => metric.metric)).toContain('dps');
		expect(referenceDiffs.dps?.tone).toBe('positive');
	});

	it('merges the two hands into one attack parent', async () => {
		const { rows, maxDamage } = await loadAttackRows();

		expect(rows).toHaveLength(1);
		expect(rows[0].subRows!.map(row => row.metric.name)).toEqual(['Attack (Main Hand)', 'Attack (Off Hand)']);
		expect(rows[0].metric.damage).toBeCloseTo(
			rows[0].subRows!.reduce((total, row) => total + row.metric.damage, 0),
			6,
		);
		expect(maxDamage).toBe(rows[0].metric.damage);
		expect(rows[0].metric.totalDamagePercent).toBeCloseTo(100, 6);
	});
});
