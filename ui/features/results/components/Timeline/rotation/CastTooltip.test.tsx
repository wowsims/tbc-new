import i18n from '@i18n/config';
import { Entity } from '@sim/proto/combat_log';
import { renderWithHost } from '@testing/react';
import { mockSubscriptions } from '@testing/sim/subscriptions';
import { castLog, damageLog, TARGET, UNDEAD_VERSUS } from '@testing/storybook/fixtures/results-views';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../../assets/locales/en/translation.json';
import { CastTooltip, type CastTooltipProps } from './CastTooltip';

vi.mock('@sim/state/subscriptions', async () => mockSubscriptions());

const render = (props: CastTooltipProps) =>
	renderWithHost(<CastTooltip {...props} />, {
		sim: { getShowDamageMetrics: () => true, getShowThreatMetrics: () => true, getShowHealingMetrics: () => true },
	}).container;

// The test setup loads no locale, and the copy is what these cases pin, so the English bundle is loaded here.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('CastTooltip', () => {
	it('lists each versus source once for the hits of a cast, with its effect', () => {
		const hits = [damageLog(12.01, 244.59, { versus: UNDEAD_VERSUS }), damageLog(12.01, 489.19, { versus: UNDEAD_VERSUS })];
		const container = render({ log: castLog(12, { damageDealtLogs: hits }) });

		const sources = container.querySelectorAll('[data-testid="versus-sources"]');
		expect(sources).toHaveLength(1);
		expect(sources[0].textContent).toBe('Versus UndeadSlayer Ring ×1.05 damageSlayer Ring +78 Attack Power');
	});

	it('shows no versus section when no hit took a bonus', () => {
		const container = render({ log: castLog(12) });

		expect(container.querySelector('[data-testid="versus-sources"]')).toBeNull();
	});

	describe('with hits on two targets', () => {
		const second = new Entity('Raid Target', '', 1, true, false);
		const twoTargets = () => [damageLog(12.01, 244.59, { target: TARGET, versus: UNDEAD_VERSUS }), damageLog(12.01, 489.19, { target: second })];

		it('tags only the hit that took a bonus, and names its target in the header', () => {
			const container = render({ log: castLog(12, { damageDealtLogs: twoTargets() }) });

			const hits = container.querySelectorAll('ul li');
			expect(hits[0].querySelector('[data-testid="versus-tag"]')?.textContent).toBe('Undead');
			expect(hits[1].querySelector('[data-testid="versus-tag"]')).toBeNull();
			expect(container.querySelector('[data-testid="versus-sources"] span')?.textContent).toBe('Versus Undead [Target 1]');
		});

		it('lists every target that took the bonus, in the order first hit', () => {
			const hits = [
				damageLog(12.01, 244.59, { target: second, versus: UNDEAD_VERSUS }),
				damageLog(12.01, 489.19, { target: TARGET, versus: UNDEAD_VERSUS }),
				damageLog(12.02, 100, { target: second, versus: UNDEAD_VERSUS }),
			];
			const container = render({ log: castLog(12, { damageDealtLogs: hits }) });

			expect(container.querySelector('[data-testid="versus-sources"] span')?.textContent).toBe('Versus Undead [Target 2], [Target 1]');
		});

		it('names no target in the header when every hit landed on one target', () => {
			const hits = [
				damageLog(12.01, 244.59, { target: TARGET, versus: UNDEAD_VERSUS }),
				damageLog(12.01, 489.19, { target: TARGET, versus: UNDEAD_VERSUS }),
			];
			const container = render({ log: castLog(12, { damageDealtLogs: hits }) });

			expect(container.querySelector('[data-testid="versus-sources"] span')?.textContent).toBe('Versus Undead');
			expect(container.querySelectorAll('[data-testid="versus-tag"]')).toHaveLength(2);
		});
	});
});
