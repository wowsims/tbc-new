import { Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { defaultSimWarnings } from './default_warnings';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => {
	serveDatabase();
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('defaultSimWarnings', () => {
	it('names the talents a taken back point breaks, and nothing for a build the game allows', async () => {
		const { player } = await makeIndividualSim({ spec: Spec.SpecMage });
		const warnings = () => defaultSimWarnings(player).flatMap(warning => warning.getContent());

		player.setTalentsString('2500052300030150330125--053500031003001');
		expect(warnings().filter(Boolean)).toEqual([]);

		player.setTalentsString('2400052300030150330125--053500031003001');
		expect(warnings().join()).toContain('Presence of Mind');
	});
});
