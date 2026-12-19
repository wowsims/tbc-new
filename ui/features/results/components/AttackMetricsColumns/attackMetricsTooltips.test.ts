import i18n from '@i18n/config';
import type { ActionMetrics } from '@sim/proto/sim_result';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { customMetricsGroups } from './attackMetricsTooltips';

// The real English copy, so a key's label is told apart from the group's.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const action = (keys: string[]) => ({ spellSchool: null, customMetrics: keys.map(key => ({ key, value: 1, percentage: 10 })) }) as unknown as ActionMetrics;

describe('customMetricsGroups', () => {
	it('labels the group as spec metrics and each value by its key, a key named group included', () => {
		const [group] = customMetricsGroups(action(['group', 'spec_metric']));

		expect(group.name).toBe('Spec metrics');
		expect(group.data.map(entry => entry.name)).toEqual(['group', 'spec_metric']);
	});

	it('gives an action that records no values no group', () => {
		expect(customMetricsGroups(action([]))).toEqual([]);
	});
});
